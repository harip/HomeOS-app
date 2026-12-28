import { add, along, centroid, direction, dist, length, sub, times, type Point } from './geometry.ts';
import type { Fix, ScannedWall } from './types.ts';

/**
 * Applies the lengths a person typed. Typed lengths are kept exactly. With square corners, no wall
 * turns: the walls nobody measured share the difference, longer ones taking more of it.
 * `conflict` is true when the typed lengths can't all be right.
 */
export function applyFixes(
  walls: ScannedWall[],
  closed: boolean,
  fixes: Record<string, Fix>,
  anchors: Set<string> = new Set(),
): { walls: ScannedWall[]; conflict: boolean } {
  const known = walls.filter((w) => fixes[w.id]);
  if (known.length === 0) return { walls, conflict: false };

  const directions = walls.map(direction);
  const lengths = walls.map((w) => (fixes[w.id]?.square ? fixes[w.id].length : length(w)));
  const free = walls.map((w) => !fixes[w.id]?.square);

  if (closed && known.some((w) => fixes[w.id].square)) {
    // How far the loop misses closing, and the smallest weighted change that closes it.
    const gap = directions.reduce((sum, d, i) => add(sum, times(d, lengths[i])), { x: 0, y: 0 });
    let [xx, xy, yy] = [0, 0, 0];
    directions.forEach((d, i) => {
      if (!free[i]) return;
      const weight = lengths[i] ** 2;
      xx += weight * d.x * d.x;
      xy += weight * d.x * d.y;
      yy += weight * d.y * d.y;
    });
    const tiny = 1e-9 * (xx + yy) + 1e-12;
    const det = (xx + tiny) * (yy + tiny) - xy * xy;
    const push = { x: (-(yy + tiny) * gap.x + xy * gap.y) / det, y: (xy * gap.x - (xx + tiny) * gap.y) / det };
    directions.forEach((d, i) => {
      if (free[i]) lengths[i] += lengths[i] ** 2 * (d.x * push.x + d.y * push.y);
    });
    const left = directions.reduce((sum, d, i) => add(sum, times(d, lengths[i])), { x: 0, y: 0 });
    if (Math.hypot(left.x, left.y) > 0.01 || lengths.some((l) => l < 0.05)) return { walls, conflict: true };
  }

  const corners: Point[] = [walls[0].a];
  lengths.forEach((l, i) => corners.push(add(corners[i], times(directions[i], l))));
  let result = walls.map((w, i) => ({ ...w, a: corners[i], b: corners[closed && i === walls.length - 1 ? 0 : i + 1] }));

  // Without square corners, only the far end moves and the next wall turns to meet it.
  walls.forEach((w, i) => {
    const fix = fixes[w.id];
    if (!fix || fix.square) return;
    const end = along(result[i], fix.length);
    result[i] = { ...result[i], b: end };
    const next = (i + 1) % walls.length;
    if (closed || next > 0) result[next] = { ...result[next], a: end };
  });

  // Keep the room where it was. Walls shared with another room hold it in place.
  const held = walls.flatMap((w, i) =>
    anchors.has(w.id) ? [sub(w.a, result[i].a), sub(w.b, result[i].b)] : [],
  );
  const shift = held.length
    ? times(held.reduce(add), 1 / held.length)
    : sub(centroid(walls.map((w) => w.a)), centroid(result.map((w) => w.a)));
  result = result.map((w) => ({ ...w, a: add(w.a, shift), b: add(w.b, shift) }));

  const missed = result.some((w) => fixes[w.id] && Math.abs(dist(w.a, w.b) - fixes[w.id].length) > 0.01);
  return missed ? { walls, conflict: true } : { walls: result, conflict: false };
}
