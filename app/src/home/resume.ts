import { along, angleBetween, bounds, dist, inside, length, mid, nearest, type Point, type Segment } from './geometry.ts';
import { overlap, overlapToSettle } from './overlap.ts';
import { addRoom, changeRoom, firstName, newRoom, settleDouble } from './rooms.ts';
import { splitRooms } from './split.ts';
import type { RoomScan, SavedRoom, Space } from './types.ts';
import { worthKeeping } from './walk.ts';

/*
 * Going on with a whole house scan later. The person may have stopped halfway through a room, such as a hall.
 * That room is put together with the new scan before it is cut into rooms. The first scan is kept with the room.
 */

const spots = (s: Segment): Point[] => {
  const steps = Math.max(2, Math.ceil(length(s) / 0.1));
  return Array.from({ length: steps + 1 }, (_, i) => along(s, (length(s) * i) / steps));
};

/** True if part of the floor's edge, wider than a missed corner, has no wall or door. */
export function isOpen(scan: RoomScan): boolean {
  const solid: Segment[] = [...scan.walls, ...scan.openings.filter((o) => o.kind !== 'window')];
  return scan.floor.some((a, i) => {
    const edge = { a, b: scan.floor[(i + 1) % scan.floor.length] };
    const bare = spots(edge).filter((p) => solid.every((s) => nearest(p, s).distance > 0.25));
    return bare.length > 1 && dist(bare[0], bare[bare.length - 1]) > 0.4;
  });
}

const height = (scan: RoomScan) => Math.min(...scan.walls.map((w) => w.base));
const sameFloor = (a: RoomScan, b: RoomScan) => !a.walls.length || !b.walls.length || Math.abs(height(a) - height(b)) < 1;

/** The new scan with the parts of old ones that it didn't see again. */
function together(scan: RoomScan, old: RoomScan[]): RoomScan {
  const again = (w: Segment) => {
    const beside = scan.walls.filter((n) => angleBetween(n, w) < 0.2);
    const all = spots(w);
    return all.filter((p) => beside.some((n) => nearest(p, n).distance < 0.1)).length > all.length * 0.8;
  };
  return {
    ...scan,
    walls: [...scan.walls, ...old.flatMap((o) => o.walls.filter((w) => !again(w)))],
    openings: [...scan.openings, ...old.flatMap((o) => o.openings.filter((x) => !scan.openings.some((n) => dist(mid(n.a, n.b), mid(x.a, x.b)) < 0.4)))],
    things: [...scan.things, ...old.flatMap((o) => o.things.filter((x) => !scan.things.some((n) => n.kind === x.kind && dist(n.center, x.center) < 0.6)))],
  };
}

/** Places all over a floor. */
function within(floor: Point[]): Point[] {
  const b = bounds(floor);
  const out: Point[] = [];
  for (let x = b.minX + 0.2; x < b.maxX; x += 0.4) for (let y = b.minY + 0.2; y < b.maxY; y += 0.4) if (inside({ x, y }, floor)) out.push({ x, y });
  return out;
}

/** Adds what one whole house scan saw. `label` names the kind of a room. */
export function addWalk(space: Space, scan: RoomScan, path: Point[], label: (part: RoomScan) => string | undefined): Space {
  const add = (to: Space, part: RoomScan) => {
    const named = { ...part, label: label(part) };
    return worthKeeping(named) ? settleDouble(addRoom(to, newRoom(firstName(to, named.label), named)), named.id) : to;
  };
  const alone = splitRooms(scan, path);
  // Only half rooms that the new scan reached. Lengths someone typed must not be lost.
  const half = space.rooms.filter((r) => Object.keys(r.fixes).length === 0 && sameFloor(r.scan, scan) && alone.some((p) => overlap(p.floor, r.scan.floor) > 0.05) && isOpen(r.scan));
  if (!half.length) return alone.reduce(add, space);

  const parts = splitRooms(together(scan, half.map((r) => r.scan)), path, half.flatMap((r) => within(r.scan.floor)));
  const taken = new Set<RoomScan>();
  let next = space;
  for (const room of half) {
    const whole = within(room.scan.floor);
    const share = (p: RoomScan) => whole.filter((q) => inside(q, p.floor)).length / Math.max(1, whole.length);
    // The old room must come back, whole or in parts. If not, the two scans don't fit together.
    if (parts.reduce((sum, p) => sum + share(p), 0) < overlapToSettle) return alone.reduce(add, space);
    const best = parts.filter((p) => !taken.has(p)).sort((a, b) => share(b) - share(a))[0];
    if (!best || share(best) < 0.3) return alone.reduce(add, space);
    taken.add(best);
    next = changeRoom(next, room.id, (r: SavedRoom) => ({ ...r, joined: undefined, scan: { ...best, label: r.scan.label ?? label(best) }, others: [r.scan, ...r.others] }));
  }
  return parts.filter((p) => !taken.has(p)).reduce(add, next);
}
