import { add, angleBetween, cross, crossing, direction, dist, dot, nearest, signedArea, sub, times, type Point, type Segment } from './geometry.ts';
import type { Look } from './sight.ts';
import type { RoomScan } from './types.ts';

/*
 * Whole house mode. The scan runs without a stop while the person walks, and split.ts cuts it into rooms afterwards.
 * Builds 4 to 10 ended the scan at each doorway instead. On a real phone they then stopped and started
 * again and again, and hardly recorded the next room. So nothing here may end a scan just because of where the phone is,
 * except when the scan gets too long or too large for RoomPlan, or the person takes the stairs.
 */

/** Where the phone is. `up` shares its zero with the walls. */
export type At = Point & { up: number };
export type Walk = {
  path: Point[];
  updates: number;
  level?: number;
  looks: Look[];
};
export const newWalk = (): Walk => ({ path: [], updates: 0, looks: [] });

/** The widest gap between walls that counts as a doorway, in meters. */
export const widest = 1.9;
const floorApart = 1.7;
/** Apple advises at most 5 minutes and about 9 by 9 m. Past the first limit we wait for a doorway, past the second we don't. */
const limits = { seconds: [240, 330], meters: [9, 14] };
const perSecond = 1 / 0.35;

export const crosses = (p: Point, q: Point, s: Segment) => {
  const side = (a: Point, b: Point, c: Point) => cross(sub(b, a), sub(c, a)) > 0;
  return side(s.a, s.b, p) !== side(s.a, s.b, q) && side(p, q, s.a) !== side(p, q, s.b);
};
export const walkedThrough = (path: Point[], s: Segment) => path.some((p, i) => i > 0 && crosses(path[i - 1], p, s));

/** The other side of the same wall ends beside this end, so it only counts as touching if it goes on from there. */
const touches = (p: Point, out: Point, s: Segment, o: Segment) =>
  nearest(p, o).distance < 0.35 && (angleBetween(s, o) > 0.3 || Math.max(dot(sub(o.a, p), out), dot(sub(o.b, p), out)) > 0.35);

/** Ends of walls and doors that touch nothing. */
export function looseEnds(solid: Segment[]) {
  const all = solid.flatMap((s, i) =>
    [{ p: s.a, s, out: times(direction(s), -1) }, { p: s.b, s, out: direction(s) }].filter((e) => !solid.some((o, k) => k !== i && touches(e.p, e.out, s, o))));
  // A short piece that touches nothing is a pillar or a screen, not the side of a doorway.
  return all.filter((e) => dist(e.s.a, e.s.b) > 1 || !all.some((o) => o !== e && o.s === e.s));
}

/** Gaps as wide as a door, where a wall stops and goes on, or stops just before a corner. */
export function gaps(scan: RoomScan): Segment[] {
  const solid: Segment[] = [...scan.walls, ...scan.openings.filter((o) => o.kind !== 'window')];
  const loose = looseEnds(solid);
  const found: Segment[] = [];
  for (const [i, { p, s, out }] of loose.entries()) {
    // The wall goes on after the gap.
    for (const other of loose.slice(i + 1)) {
      const gap = { a: p, b: other.p };
      if (other.s !== s && dist(p, other.p) <= widest && Math.min(angleBetween(gap, s), angleBetween(gap, other.s)) < 0.45) found.push(gap);
    }
    // The gap ends at a wall that runs across.
    for (const o of solid) {
      const end = o === s ? null : crossing({ a: p, b: add(p, out) }, o);
      // A sliver of wall beside the door may hide the exact corner.
      if (end && dot(sub(end, p), out) > 0 && dist(p, end) <= widest + 0.3 && nearest(end, o).distance < 0.35) found.push({ a: p, b: end });
    }
  }
  return found.filter((g) => dist(g.a, g.b) > 0.4);
}

/** Adds the phone's latest place. `stop` says why RoomPlan needs a fresh scan. The next one begins at once. */
export function follow(walk: Walk, at: At, live: { scan?: RoomScan; look?: string } = {}): { walk: Walk; stop?: 'floor' | 'long' } {
  const last = walk.path[walk.path.length - 1];
  const path = !last || dist(last, at) > 0.05 ? [...walk.path, { x: at.x, y: at.y }] : walk.path;
  const next: Walk = { ...walk, path, updates: walk.updates + 1, level: walk.level ?? at.up };
  if (live.look) next.looks = [...walk.looks, { x: at.x, y: at.y, kind: live.look }];
  if (Math.abs(at.up - next.level!) > floorApart) return { walk: next, stop: 'floor' };
  const seconds = next.updates / perSecond;
  const size = Math.max(...(['x', 'y'] as const).map((k) => path.reduce((m, p) => Math.max(m, p[k]), -Infinity) - path.reduce((m, p) => Math.min(m, p[k]), Infinity)));
  const past = (n: 0 | 1) => seconds > limits.seconds[n] || size > limits.meters[n];
  if (past(1) || (past(0) && justThrough(next, live.scan))) return { walk: next, stop: 'long' };
  return { walk: next };
}

/** True just after a doorway, the best moment for a break. */
function justThrough({ path }: Walk, scan?: RoomScan) {
  const now = path[path.length - 1];
  const recent = path.slice(-12);
  return [...(scan?.walls ?? []), ...(scan?.openings ?? []), ...(scan ? gaps(scan) : [])].some((s) => walkedThrough(recent, s) && Math.abs(cross(direction(s), sub(now, s.a))) > 0.6);
}

/** Too little to be a room, such as a glance through a doorway. */
export const worthKeeping = (scan: RoomScan) => scan.walls.length > (scan.part ? 1 : 2) && scan.floor.length > 2 && Math.abs(signedArea(scan.floor)) >= (scan.label === 'closet' ? 0.4 : 1);
