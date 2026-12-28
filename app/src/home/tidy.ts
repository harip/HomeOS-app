import {
  add, along, angleBetween, crossing, direction, dist, dot, length, mid, nearest, sub, times, type Point, type Segment,
} from './geometry.ts';
import type { ScannedWall } from './types.ts';

/** First guesses. Tune them with real scans. */
export const limits = {
  /** Walls this close, side by side, count as one. About 4 inches inside a room, 6 between rooms. */
  duplicateGap: 0.1,
  sharedGap: 0.15,
  parallel: (5 * Math.PI) / 180,
  /** Corners this close to 90 degrees become square. */
  square: (5 * Math.PI) / 180,
  /** Wall ends this close belong to the same corner. */
  corner: 0.4,
};

/** How much of a wall runs beside another one, and how far apart they are. */
export function beside(wall: Segment, other: Segment) {
  const d = direction(wall);
  const ends = [other.a, other.b].map((p) => dot(sub(p, wall.a), d)).sort((x, y) => x - y);
  const from = Math.max(0, ends[0]);
  const to = Math.min(length(wall), ends[1]);
  const center = along(wall, (from + to) / 2);
  const facing = nearest(center, other).point;
  return { from, to, overlap: to - from, offset: sub(facing, center) };
}

/** Joins walls of one room that were captured twice. The longer wall keeps its name. */
export function joinDuplicates(walls: ScannedWall[]) {
  const result = walls.map((w) => ({ ...w }));
  let joined = 0;
  for (let i = 0; i < result.length; i++) {
    for (let j = i + 1; j < result.length; j++) {
      const [long, short] = length(result[i]) >= length(result[j]) ? [result[i], result[j]] : [result[j], result[i]];
      if (angleBetween(long, short) > limits.parallel) continue;
      const pair = beside(long, short);
      if (pair.overlap < length(short) / 2 || Math.hypot(pair.offset.x, pair.offset.y) > limits.duplicateGap) continue;

      const share = length(short) / (length(long) + length(short));
      const d = direction(long);
      const shift = times(pair.offset, share);
      const ends = [long.a, long.b, short.a, short.b].map((p) => dot(sub(p, long.a), d));
      const start = add(long.a, shift);
      const merged = {
        ...long,
        a: add(start, times(d, Math.min(...ends))),
        b: add(start, times(d, Math.max(...ends))),
        height: Math.max(long.height, short.height),
        base: Math.min(long.base, short.base),
      };
      result.splice(j, 1);
      result[i] = merged;
      joined++;
      j = i;
    }
  }
  return { walls: result, joined };
}

export type Chain = { walls: ScannedWall[]; closed: boolean; extras: ScannedWall[] };

/** Puts the walls in order around the room, each ending where the next begins. */
export function chain(walls: ScannedWall[]): Chain {
  const left = [...walls].sort((p, q) => length(q) - length(p));
  const first = left.shift();
  if (!first) return { walls: [], closed: false, extras: [] };
  const ordered = [first];
  const flip = (w: ScannedWall) => ({ ...w, a: w.b, b: w.a });

  const closest = (p: Point) => {
    let best: { index: number; gap: number; atEnd: boolean } | null = null;
    left.forEach((w, index) => {
      for (const atEnd of [false, true]) {
        const gap = dist(p, atEnd ? w.b : w.a);
        if (gap <= limits.corner && (!best || gap < best.gap)) best = { index, gap, atEnd };
      }
    });
    return best as { index: number; gap: number; atEnd: boolean } | null;
  };
  const closes = () => ordered.length > 2 && dist(ordered[ordered.length - 1].b, ordered[0].a) <= limits.corner;

  while (!closes()) {
    const next = closest(ordered[ordered.length - 1].b);
    if (!next) break;
    const [wall] = left.splice(next.index, 1);
    ordered.push(next.atEnd ? flip(wall) : wall);
  }
  const closed = closes();
  while (!closed) {
    const before = closest(ordered[0].a);
    if (!before) break;
    const [wall] = left.splice(before.index, 1);
    ordered.unshift(before.atEnd ? wall : flip(wall));
  }
  return { walls: ordered, closed, extras: left };
}

/** The room's main direction, 0 to 90 degrees. Long walls count for more. */
export function mainAngle(walls: Segment[]) {
  let x = 0;
  let y = 0;
  for (const w of walls) {
    const d = direction(w);
    const angle = Math.atan2(d.y, d.x) * 4;
    x += Math.cos(angle) * length(w);
    y += Math.sin(angle) * length(w);
  }
  return Math.atan2(y, x) / 4;
}

/** Moves neighboring wall ends to a shared corner. */
export function closeCorners(walls: ScannedWall[], closed: boolean): ScannedWall[] {
  const result = walls.map((w) => ({ ...w }));
  const count = closed ? walls.length : walls.length - 1;
  for (let i = 0; i < count; i++) {
    const [w, next] = [walls[i], walls[(i + 1) % walls.length]];
    const meeting = crossing(w, next);
    const near = meeting && dist(meeting, w.b) < 0.6 && dist(meeting, next.a) < 0.6;
    const corner = near ? meeting : mid(w.b, next.a);
    result[i].b = corner;
    result[(i + 1) % walls.length].a = corner;
  }
  return result;
}

/** Turns walls that are nearly in line with the room, so its near-square corners become square. */
export function squareUp(walls: ScannedWall[], closed: boolean) {
  const main = mainAngle(walls);
  const quarter = Math.PI / 2;
  const turned = walls.map((w) => {
    const d = direction(w);
    const angle = Math.atan2(d.y, d.x);
    const target = main + Math.round((angle - main) / quarter) * quarter;
    if (Math.abs(angle - target) > limits.square) return w;
    const center = mid(w.a, w.b);
    const half = times({ x: Math.cos(target), y: Math.sin(target) }, length(w) / 2);
    return { ...w, a: sub(center, half), b: add(center, half) };
  });

  let squared = 0;
  const count = closed ? walls.length : walls.length - 1;
  for (let i = 0; i < count; i++) {
    const off = (list: ScannedWall[]) => quarter - angleBetween(list[i], list[(i + 1) % list.length]);
    if (off(walls) > (0.5 * Math.PI) / 180 && off(walls) <= 2 * limits.square && off(turned) < 1e-6) squared++;
  }
  return { walls: turned, squared };
}
