import type { ScanEvent, ScannerRef } from '../../modules/home-scanner';
import type { Aim, Live } from '../home/coach.ts';
import { centroid } from '../home/geometry.ts';
import { sampleSpace } from '../home/sample.ts';
import type { RoomScan } from '../home/types.ts';
import type { At } from '../home/walk.ts';

/**
 * Plays the sample home back as if it were being scanned, so the scan screens can be checked in the
 * Simulator, which has no LiDAR. Development builds only. The seventh room repeats the kitchen.
 */
export function fakeScanner(onEvent: (event: ScanEvent) => void, onLive: (live: Live & { scan?: RoomScan }) => void, walking = false): ScannerRef {
  if (walking) return fakeWalk(onEvent, onLive);
  let count = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let scan: RoomScan;
  return {
    async startRoom(_space, id, continuing) {
      if (!continuing) count = 0;
      const source = sampleSpace.rooms[count % sampleSpace.rooms.length].scan;
      count++;
      const rename = (old: string) => `${id}-${old}`;
      scan = {
        ...source, id,
        walls: source.walls.map((w) => ({ ...w, id: rename(w.id) })),
        openings: source.openings.map((o) => ({ ...o, id: rename(o.id), wall: o.wall && rename(o.wall) })),
        things: source.things.map((t) => ({ ...t, id: rename(t.id) })),
      };
      let share = 0;
      onEvent({ type: 'started' });
      timer = setInterval(() => {
        share = Math.min(1, share + 0.05);
        onLive({ share, covered: share === 1, aim: fakeAim(share), scan: { ...scan, walls: scan.walls.slice(0, 1 + Math.floor(share * 4)) } });
      }, 350);
    },
    async finishRoom() {
      clearInterval(timer);
      onEvent({ type: 'saving' });
      setTimeout(() => onEvent({ type: 'saved', scan }), 600);
    },
    async nextRoom() {},
    async close() {
      clearInterval(timer);
    },
  };
}

const copy = (source: RoomScan, id: string): RoomScan => ({
  ...source, id,
  walls: source.walls.map((w) => ({ ...w, id: `${id}-${w.id}` })),
  openings: source.openings.map((o) => ({ ...o, id: `${id}-${o.id}`, wall: o.wall && `${id}-${o.wall}` })),
  things: source.things.map((t) => ({ ...t, id: `${id}-${t.id}` })),
});

/** Someone turning right as the room fills in, with a stop for each kind of prompt. */
function fakeAim(share: number): Aim | undefined {
  if (share >= 1) return undefined;
  if (share > 0.8) return { kind: 'turn', turn: -70, tilt: 0, missing: true };
  if (share > 0.65) return { kind: 'walk', turn: 5, tilt: 0 };
  if (share > 0.5) return { kind: 'tilt', turn: 0, tilt: 35 };
  return { kind: 'turn', turn: 90 - ((share * 200) % 60), tilt: 0 };
}

/** Walks through the sample home from room to room, then back into the kitchen. */
function fakeWalk(onEvent: (event: ScanEvent) => void, onLive: (live: Live & { scan?: RoomScan }) => void): ScannerRef {
  const rooms = sampleSpace.rooms.map((r) => r.scan);
  const stops = [...rooms, rooms[0]].map((r) => centroid(r.floor));
  let [stop, along, share] = [0, 0, 0];
  let scan: RoomScan | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  const at = (): At => {
    const [p, q] = [stops[stop], stops[Math.min(stop + 1, stops.length - 1)]];
    return { x: p.x + (q.x - p.x) * along, y: p.y + (q.y - p.y) * along, up: 1.4 };
  };
  /** Looks along the way it walks. */
  const facing = () => {
    const [p, q] = [stops[stop], stops[Math.min(stop + 1, stops.length - 1)]];
    return (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
  };
  const save = (ended: RoomScan | null) => { if (ended) setTimeout(() => onEvent({ type: 'saved', scan: ended }), 900); };
  /** One scan that takes in every room on the way, as RoomPlan does. */
  let been = new Set<number>();
  const here = () => Math.min(along > 0.5 ? stop + 1 : stop, stops.length - 1) % rooms.length;
  const whole = (id: string): RoomScan => {
    const parts = [...been].map((n) => copy(rooms[n], `${id}-${n}`));
    return { ...parts[0], id, label: undefined, walls: parts.flatMap((p) => p.walls), openings: parts.flatMap((p) => p.openings), things: parts.flatMap((p) => p.things) };
  };
  const capture = (id: string) => {
    been = new Set([here()]);
    scan = whole(id);
    onEvent({ type: 'started' });
  };
  const tick = () => {
    // Look around, then walk on.
    if (share >= 1 || along > 0) along += 0.08;
    if (along >= 1 && stop < stops.length - 1) [stop, along] = [stop + 1, 0];
    if (along >= 1) along = 0;
    if (!scan) return onLive({ share: 0, covered: false, lost: false, at: at(), facing: facing() });
    if (!been.has(here())) {
      been.add(here());
      share = 0;
    }
    scan = whole(scan.id);
    share = Math.min(1, share + 0.1);
    onLive({ share, covered: share === 1, aim: fakeAim(share), at: at(), facing: facing(), look: rooms[here()].label, scan });
  };
  return {
    async startRoom(_space, id, continuing) {
      if (continuing && !timer) {
        onEvent({ type: 'locating' });
        await new Promise((done) => setTimeout(done, 2500));
      }
      timer ??= setInterval(tick, 350);
      capture(id);
    },
    async nextRoom(id) {
      save(scan);
      capture(id);
    },
    async finishRoom() {
      onEvent({ type: 'saving' });
      save(scan);
      scan = null;
    },
    async close() {
      clearInterval(timer);
      timer = undefined;
    },
  };
}
