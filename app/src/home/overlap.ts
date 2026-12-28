import { bounds, inside, type Point } from './geometry.ts';
import type { RoomScan, SavedRoom } from './types.ts';

/** Ask when this much of the smaller floor is covered. Neighbors share only a wall's width. A first guess. */
export const overlapToAsk = 0.3;

/** In whole house mode nobody is asked, so it must clearly be the same room. */
export const overlapToSettle = 0.6;

/** How much of the smaller floor lies inside the other one, 0 to 1. */
export function overlap(p: Point[], q: Point[]) {
  if (p.length < 3 || q.length < 3) return 0;
  const step = 0.1;
  const [r, s] = [bounds(p), bounds(q)];
  let [inP, inQ, inBoth] = [0, 0, 0];
  for (let x = Math.min(r.minX, s.minX) + step / 2; x < Math.max(r.maxX, s.maxX); x += step) {
    for (let y = Math.min(r.minY, s.minY) + step / 2; y < Math.max(r.maxY, s.maxY); y += step) {
      const [a, b] = [inside({ x, y }, p), inside({ x, y }, q)];
      if (a) inP++;
      if (b) inQ++;
      if (a && b) inBoth++;
    }
  }
  return inBoth / Math.max(1, Math.min(inP, inQ));
}

const floorHeight = (scan: RoomScan) => Math.min(...scan.walls.map((w) => w.base));

/** The saved room that a new scan covers, if there is one on the same floor of the building. */
export function findDouble(scan: RoomScan, rooms: SavedRoom[], least = overlapToAsk): SavedRoom | null {
  let best: { room: SavedRoom; share: number } | null = null;
  for (const room of rooms) {
    if (scan.walls.length && room.scan.walls.length && Math.abs(floorHeight(scan) - floorHeight(room.scan)) > 1) continue;
    const share = overlap(scan.floor, room.scan.floor);
    if (share >= least && (!best || share > best.share)) best = { room, share };
  }
  return best?.room ?? null;
}
