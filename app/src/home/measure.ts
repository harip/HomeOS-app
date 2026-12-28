import { along, dist, length, nearest, type Point } from './geometry.ts';
import { wallAt } from './plan.ts';
import type { Home } from './types.ts';

export type Spot = Point & { z: number };
/** One tap on a wall measures it. A second tap measures between the two points. */
export type Measuring = { spots: Spot[]; line: Spot[]; meters: number | null; wall?: string };
export const notMeasuring: Measuring = { spots: [], line: [], meters: null };

/** `reach` is how close a tap must be to snap to a corner or wall, in meters. */
export function tapMeasure(home: Home, now: Measuring, tap: Spot, reach: number): Measuring {
  const hit = wallAt(home, tap, reach);
  let spot = tap;
  if (hit) {
    const { wall } = hit;
    const near = nearest(tap, wall);
    const corner = [wall.a, wall.b].find((p) => dist(p, tap) <= reach);
    spot = { ...(corner ?? near.point), z: tap.z };
  }
  if (now.spots.length === 1) {
    const first = now.spots[0];
    const meters = Math.hypot(spot.x - first.x, spot.y - first.y, spot.z - first.z);
    if (meters < 0.05) return now;
    return { spots: [first, spot], line: [first, spot], meters };
  }
  if (!hit) return { spots: [spot], line: [spot], meters: null };
  const { wall, room } = hit;
  const ends = [wall.a, along(wall, length(wall))].map((p) => ({ ...p, z: tap.z }));
  return { spots: [spot], line: ends, meters: length(wall), wall: `${room.name}, wall ${wall.label}` };
}
