import type { ScanEvent } from '../../modules/home-scanner/src/HomeScanner.ts';
import { addRoom, firstName, newRoom } from './rooms.ts';
import { WalkSession, type LiveScan } from './session.ts';
import type { RoomScan, Space } from './types.ts';

/*
 * A recording holds everything the scanner told the app during a scan, one JSON object a line.
 * Playing it back runs the same code as the walk did, so a change can be tried on a real walk without walking.
 * It holds no pictures. It can't replay what RoomPlan or ARKit do, only what they answered.
 */

export const version = 1;
type Line = { t: number } & (
  /** `mode` is "room" when each scan is one room, as the person said. Otherwise it's a whole house walk. */
  | { kind: 'start'; version: number; build: string; space: Space; mode?: 'room' }
  | { kind: 'begin'; scan: string }
  /** `scan` is left out while it stays the same as in the line before. */
  | { kind: 'live'; live: Omit<LiveScan, 'scan'>; scan?: RoomScan; same?: true }
  | { kind: 'event'; event: ScanEvent }
  | { kind: 'done' }
);
type Entry = Line extends infer L ? (L extends unknown ? Omit<L, 't'> : never) : never;

/** Millimeters are enough, and make the file much smaller. */
const short = (value: unknown) => JSON.stringify(value, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));

/** Writes lines in batches. A recording that can't be saved must never disturb a scan. */
export class Recorder {
  private lines: string[] = [];
  private last = '';
  private readonly began = Date.now();
  private readonly save: (text: string) => void;
  constructor(save: (text: string) => void) { this.save = save; }

  add(entry: Entry) {
    this.lines.push(short({ t: (Date.now() - this.began) / 1000, ...entry }));
    if (entry.kind !== 'live' || this.lines.length > 15) this.flush();
  }

  live({ scan, ...live }: LiveScan) {
    // The date changes with every update and says nothing.
    const text = scan ? short({ ...scan, date: '' }) : '';
    if (!scan) this.add({ kind: 'live', live });
    else if (text === this.last) this.add({ kind: 'live', live, same: true });
    else this.add({ kind: 'live', live, scan: { ...scan, date: '' } });
    this.last = text;
  }

  flush() {
    if (!this.lines.length) return;
    try { this.save(`${this.lines.join('\n')}\n`); } catch { /* The scan matters more. */ }
    this.lines = [];
  }
}

export type Replay = { build: string; space: Space; notes: string[]; path: { x: number; y: number }[]; scans: RoomScan[] };

/** Plays a recording back with the code as it is now. */
export function replay(text: string): Replay {
  const session = new WalkSession();
  const out: Replay = { build: '?', space: { version: 1, id: 'replay', name: 'Replay', kind: 'home', rooms: [], designs: [] } as unknown as Space, notes: [], path: [], scans: [] };
  let scan: RoomScan | undefined;
  let told = false;
  let single = false;
  for (const row of text.split('\n')) {
    if (!row.startsWith('{')) continue;
    let line: Line;
    // The app may have been closed in the middle of a line.
    try { line = JSON.parse(row); } catch { out.notes.push('A broken line was skipped'); continue; }
    const at = `${Math.round(line.t)} s`;
    if (line.kind === 'start') {
      if (line.version !== version) throw new Error(`Recording version ${line.version} isn't known`);
      [out.build, out.space, single] = [line.build, line.space, line.mode === 'room'];
    } else if (line.kind === 'begin') {
      session.begin(line.scan);
      [scan, told] = [undefined, false];
      out.notes.push(`${at}: scan begins`);
    } else if (line.kind === 'live') {
      scan = line.same ? scan : line.scan;
      if (line.live.lost !== undefined) continue;
      if (line.live.at) out.path.push({ x: line.live.at.x, y: line.live.at.y });
      if (single) continue;
      const stop = session.update({ ...line.live, scan });
      if (stop && !told) { told = true; out.notes.push(`${at}: the code now would stop here: ${stop}`); }
    } else if (line.kind === 'event') {
      if (line.event.type === 'saved') {
        const before = out.space.rooms.length;
        out.scans.push(line.event.scan);
        const { scan: room } = line.event;
        out.space = single ? addRoom(out.space, newRoom(firstName(out.space, room.label), room)) : session.add(out.space, room);
        out.notes.push(`${at}: scan with ${line.event.scan.walls.length} walls saved, ${before} rooms before, ${out.space.rooms.length} after`);
      } else if (line.event.type === 'error') out.notes.push(`${at}: error: ${line.event.message}`);
      else out.notes.push(`${at}: ${line.event.type}`);
    } else out.notes.push(`${at}: I'm done`);
  }
  return out;
}

/** The recordings inside a shared scan report. Reports from builds 11 and 12 only have "Shape" lines, which are turned into recordings. */
export function recordingsIn(report: string): { name: string; text: string }[] {
  const parts = report.split(/^=== RECORDING (.+) ===$/m);
  const found = parts.slice(1).flatMap((name, i) => (i % 2 === 0 ? [{ name, text: parts[i + 2] }] : []));
  // Scans of one walk follow each other until the scanner closes.
  const shapes = parts[0].split(/^.*Scanner closed$/m).flatMap((walk) => {
    const all = [...walk.matchAll(/^(\S+) \[\w+\] Shape (\{.*\})$/gm)];
    return all.length ? [{ name: `shape-${all[0][1].replace(/:/g, '')}`, text: fromShapes(all.map((m) => JSON.parse(m[2]))) }] : [];
  });
  return [...shapes, ...found];
}

type Shape = { walls: number[][]; openings: [string, ...number[]][]; floor: number[]; things: [string, number, number][]; path: number[] };

function fromShapes(shapes: Shape[]): string {
  // Before build 14, each scan counted from where the phone was when it began. See Origin.swift.
  let shift = { x: 0, y: 0 };
  let t = 0;
  let last: { x: number; y: number } | undefined;
  return shapes.flatMap((shape, n): Line[] => {
    const plain = (list: number[]) => list.flatMap((x, i) => (i % 2 ? [] : [{ x: x / 100, y: list[i + 1] / 100 }]));
    const [first] = plain(shape.path);
    if (last && first && Math.hypot(first.x, first.y) < 0.5 && Math.hypot(last.x - first.x, last.y - first.y) > 1) shift = { x: last.x - first.x, y: last.y - first.y };
    const points = (list: number[]) => plain(list).map((p) => ({ x: p.x + shift.x, y: p.y + shift.y }));
    const segment = (list: number[]) => { const [a, b] = points(list); return { a, b }; };
    const id = `shape${n + 1}`;
    const scan: RoomScan = {
      id, date: '', story: 0, floor: points(shape.floor),
      walls: shape.walls.map((w, i) => ({ ...segment(w), id: `${id}w${i}`, base: 0, height: 2.5 })),
      openings: shape.openings.map(([kind, ...list], i) => ({ ...segment(list), id: `${id}o${i}`, kind: kind as 'door', bottom: 0, top: 2 })),
      things: shape.things.map(([kind, x, y], i) => ({ id: `${id}t${i}`, kind, center: points([x, y])[0], width: 0.8, depth: 0.8, height: 0.8, base: 0, angle: 0 })),
    };
    const path = points(shape.path);
    last = path[path.length - 1] ?? last;
    return [
      { t, kind: 'begin', scan: id },
      ...path.map((p): Line => ({ t: t++, kind: 'live', live: { share: 1, covered: true, at: { ...p, up: 1.4 } } })),
      { t, kind: 'event', event: { type: 'saved', scan } },
    ];
  }).map((l) => JSON.stringify(l)).join('\n');
}
