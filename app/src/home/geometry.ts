/** Everything here is in meters, seen from above: x to the right, y down the page. */
export type Point = { x: number; y: number };
export type Segment = { a: Point; b: Point };

export const add = (p: Point, q: Point): Point => ({ x: p.x + q.x, y: p.y + q.y });
export const sub = (p: Point, q: Point): Point => ({ x: p.x - q.x, y: p.y - q.y });
export const times = (p: Point, k: number): Point => ({ x: p.x * k, y: p.y * k });
export const dot = (p: Point, q: Point) => p.x * q.x + p.y * q.y;
export const cross = (p: Point, q: Point) => p.x * q.y - p.y * q.x;
export const dist = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
export const mid = (p: Point, q: Point): Point => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
export const length = (s: Segment) => dist(s.a, s.b);
export const along = (s: Segment, t: number): Point => add(s.a, times(direction(s), t));

export function direction(s: Segment): Point {
  const size = length(s);
  return size < 1e-9 ? { x: 1, y: 0 } : times(sub(s.b, s.a), 1 / size);
}

/** Smallest angle between two lines, ignoring which way they point. 0 to 90 degrees, in radians. */
export const angleBetween = (s: Segment, t: Segment) =>
  Math.asin(Math.min(1, Math.abs(cross(direction(s), direction(t)))));

export const rotate = (p: Point, angle: number): Point => ({
  x: p.x * Math.cos(angle) - p.y * Math.sin(angle),
  y: p.x * Math.sin(angle) + p.y * Math.cos(angle),
});

/** Positive when the points run clockwise on the page. */
export function signedArea(points: Point[]) {
  let sum = 0;
  points.forEach((p, i) => (sum += cross(p, points[(i + 1) % points.length])));
  return sum / 2;
}

export function centroid(points: Point[]): Point {
  const area = signedArea(points);
  if (Math.abs(area) < 1e-6) {
    return times(points.reduce(add, { x: 0, y: 0 }), 1 / Math.max(points.length, 1));
  }
  const total = { x: 0, y: 0 };
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    const c = cross(p, q);
    total.x += (p.x + q.x) * c;
    total.y += (p.y + q.y) * c;
  });
  return times(total, 1 / (6 * area));
}

export function inside(p: Point, polygon: Point[]) {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [q, r] = [polygon[i], polygon[j]];
    if (q.y > p.y !== r.y > p.y && p.x < ((r.x - q.x) * (p.y - q.y)) / (r.y - q.y) + q.x) result = !result;
  }
  return result;
}

/** Where two endless lines cross, or null when they are almost parallel. */
export function crossing(s: Segment, t: Segment): Point | null {
  const [d, e] = [direction(s), direction(t)];
  const c = cross(d, e);
  if (Math.abs(c) < 0.3) return null;
  return add(s.a, times(d, cross(sub(t.a, s.a), e) / c));
}

/** The nearest point on a segment, and how far along it that is. */
export function nearest(p: Point, s: Segment) {
  const size = length(s);
  const at = Math.max(0, Math.min(size, dot(sub(p, s.a), direction(s))));
  const point = along(s, at);
  return { point, at, distance: dist(p, point) };
}

export function bounds(points: Point[]) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/** Cuts a polygon into triangles, as indexes into its points. */
export function triangles(points: Point[]): number[] {
  const left = points.map((_, i) => i);
  if (signedArea(points) < 0) left.reverse();
  const result: number[] = [];
  let guard = points.length * points.length;
  while (left.length > 3 && guard-- > 0) {
    const ear = left.findIndex((_, i) => {
      const ids = [left[(i + left.length - 1) % left.length], left[i], left[(i + 1) % left.length]];
      const corner = ids.map((id) => points[id]);
      if (cross(sub(corner[1], corner[0]), sub(corner[2], corner[1])) <= 1e-12) return false;
      return !left.some((id) => !ids.includes(id) && inside(points[id], corner));
    });
    // A straight or broken corner has no ear. Dropping it keeps the rest valid.
    const i = ear < 0 ? 0 : ear;
    if (ear >= 0) {
      result.push(left[(i + left.length - 1) % left.length], left[i], left[(i + 1) % left.length]);
    }
    left.splice(i, 1);
  }
  return left.length === 3 ? [...result, ...left] : result;
}
