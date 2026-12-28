import { add, along, bounds, cross, direction, dist, dot, length, nearest, rotate, signedArea, sub, times, triangles, type Point } from './geometry.ts';
import { homeShared, homeStories } from './build.ts';
import type { Home, Opening, Room, Thing, Wall } from './types.ts';

/** A flat shape pulled straight up. The 3D view, the plan and the printed model are all made of these. */
export type Solid = {
  kind: 'wall' | 'floor' | 'thing' | 'glass' | 'door' | 'trim';
  id: string;
  points: Point[];
  tris: number[];
  bottom: number;
  top: number;
  /** What the floor is made of, and which way the boards run. Made up, because a scan has no materials. */
  look?: 'wood' | 'tile';
  turn?: number;
  /** Furniture to draw in place of the plain box, with its back toward the wall. */
  piece?: { name: string; x: number; y: number; width: number; depth: number; angle: number };
};

/** The scan sees only faces of walls, so the thickness of outside walls is a guess. */
export const wallThickness = 0.12;
const insideWall = 0.1;

export const solid = (kind: Solid['kind'], id: string, points: Point[], bottom: number, top: number): Solid => ({
  kind, id, points, tris: triangles(points), bottom, top,
});

/** Part of a wall with one thickness, and whatever opening is cut into it. */
export type WallPart = { wall: Wall; room: Room; from: number; to: number; thick: number; opening?: Opening; own: boolean };

/** Splits every wall where its thickness changes or an opening begins. */
export function wallParts(home: Home): WallPart[] {
  const shared = homeShared(home);
  const walls = new Map(home.rooms.flatMap((room) => room.walls.map((wall) => [wall.id, { wall, room }] as const)));
  const span = (wall: Wall, o: Opening) => {
    const d = direction(wall);
    return [o.a, o.b].map((p) => dot(sub(p, wall.a), d)).sort((x, y) => x - y);
  };

  return [...walls.values()].flatMap(({ wall, room }) => {
    const pairs = shared.filter((s) => s.wall === wall.id);
    const own = room.openings.filter((o) => o.wall === wall.id).map((opening) => ({ opening, own: true, span: span(wall, opening) }));
    // A door scanned from one side is a hole in the other room's wall too.
    const theirs = pairs.flatMap((s) => {
      const other = walls.get(s.other)!;
      return other.room.openings
        .filter((o) => o.wall === s.other)
        .map((opening) => ({ opening, own: false, span: span(wall, opening) }))
        .filter((t) => !own.some((o) => Math.min(o.span[1], t.span[1]) - Math.max(o.span[0], t.span[0]) > 0));
    });
    const holes = [...own, ...theirs];
    const size = length(wall);
    const cuts = [0, size, ...pairs.flatMap((s) => [s.from, s.to]), ...holes.flatMap((h) => h.span)]
      .map((t) => Math.max(0, Math.min(size, t)))
      .sort((x, y) => x - y)
      .filter((t, i, all) => i === 0 || t - all[i - 1] > 0.005);
    if (cuts.length > 1) cuts[cuts.length - 1] = size;

    return cuts.slice(1).map((to, i): WallPart => {
      const from = cuts[i];
      const center = (from + to) / 2;
      const pair = pairs.find((s) => s.from <= center && center <= s.to);
      const hole = holes.find((h) => h.span[0] <= center && center <= h.span[1]);
      const inner = wall.out.x === 0 && wall.out.y === 0;
      const thick = inner ? insideWall : pair ? Math.max(pair.gap, insideWall) / 2 : wallThickness;
      return { wall, room, from, to, thick, opening: hole?.opening, own: hole?.own ?? true };
    });
  });
}

/** The footprint of a wall part. Outer corners are filled in. */
export function footprint(part: WallPart, parts: WallPart[], extra = 0): Point[] {
  const { wall, room } = part;
  const size = length(wall);
  let [from, to] = [part.from, part.to];
  if ((wall.out.x !== 0 || wall.out.y !== 0) && !part.opening) {
    const grow = (corner: Point, atStart: boolean) => {
      const other = room.walls.find((w) => w !== wall && (w.out.x !== 0 || w.out.y !== 0) && dist(atStart ? w.b : w.a, corner) < 0.01);
      if (!other) return 0;
      // Only corners that point outward leave a notch to fill.
      const turn = cross(direction(atStart ? other : wall), direction(atStart ? wall : other));
      const outer = turn * cross(wall.out, direction(wall)) > 0.1;
      if (!outer) return 0;
      const theirs = parts.filter((p) => p.wall === other);
      const end = atStart ? theirs[theirs.length - 1] : theirs[0];
      return end ? end.thick : 0;
    };
    if (from === 0) from -= grow(wall.a, true);
    if (to === size) to += grow(wall.b, false);
  }
  const inner = wall.out.x === 0 && wall.out.y === 0;
  const d = direction(wall);
  const out = inner ? { x: d.y, y: -d.x } : wall.out;
  const [near, far] = inner ? [-part.thick / 2, part.thick / 2] : [0, part.thick];
  const at = (t: number, n: number) => add(along(wall, t), times(out, n));
  return [at(from - extra, near), at(to + extra, near), at(to + extra, far), at(from - extra, far)];
}

export function thingCorners(thing: { center: Point; width: number; depth: number; angle: number }): Point[] {
  const [w, d] = [thing.width / 2, thing.depth / 2];
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, y]) => add(thing.center, rotate({ x, y }, thing.angle)));
}

const shortBack = /bed|toilet/i;
const squareish = 1.25;

/** The scan doesn't say which side of a piece is the back, so take the likely side nearest a wall. */
export function facing(thing: Thing, room: Room): NonNullable<Solid['piece']> {
  const { center, width, depth } = thing;
  const long = width >= depth ? [0, 2] : [1, 3];
  const even = Math.max(width, depth) / Math.max(Math.min(width, depth), 0.01) < squareish;
  const sides = even ? [0, 1, 2, 3] : shortBack.test(thing.kind) ? [0, 1, 2, 3].filter((k) => !long.includes(k)) : long;
  const back = (k: number) => add(center, rotate({ x: 0, y: -(k % 2 ? width : depth) / 2 }, thing.angle + (k * Math.PI) / 2));
  const tables = /chair/i.test(thing.kind) ? room.things.filter((t) => /table|desk/i.test(t.kind)) : [];
  const table = tables.sort((a, b) => dist(a.center, center) - dist(b.center, center))[0];
  const score = (k: number) =>
    table && dist(table.center, center) < 1.6 ? -dist(back(k), table.center) : Math.min(...room.walls.map((w) => dist(nearest(back(k), w).point, back(k))));
  // Ties keep the first side, so a piece never flips when nothing changed.
  const best = sides.reduce((a, b) => (score(b) < score(a) - 0.01 ? b : a));
  const [w, d] = best % 2 ? [depth, width] : [width, depth];
  return { name: thing.kind, x: center.x, y: center.y, width: w, depth: d, angle: thing.angle + (best * Math.PI) / 2 };
}

const wetRoom = /kitchen|bath|toilet|laundry|shower|powder|\bwc\b/i;

/** A strip along a wall. `near` and `far` are measured away from the room. */
function strip(kind: Solid['kind'], id: string, wall: Wall, [from, to]: [number, number], [near, far]: [number, number], bottom: number, top: number): Solid[] {
  if (to - from < 0.01 || top - bottom < 0.01) return [];
  const at = (t: number, n: number) => add(along(wall, t), times(wall.out, n));
  return [solid(kind, id, [at(from, near), at(to, near), at(to, far), at(from, far)], bottom, top)];
}

/** Skirting boards, door leaves, window frames and the floor under a doorway. */
function details(part: WallPart, parts: WallPart[], floor: Pick<Solid, 'look' | 'turn'>): Solid[] {
  const { wall, opening, from, to, room } = part;
  const result: Solid[] = [];
  const inner = wall.out.x === 0 && wall.out.y === 0;
  const top = wall.base + wall.height;
  if (!inner && (!opening || opening.bottom - wall.base > 0.2)) {
    result.push(...strip('trim', wall.id, wall, [from, to], [-0.015, 0], wall.base, wall.base + 0.09));
  }
  if (!opening) return result;
  const high = Math.min(opening.top, top);
  if (opening.bottom - wall.base < 0.2) result.push({ ...solid('floor', room.id, footprint(part, parts), room.base - 0.05, room.base), ...floor });
  if (inner || !part.own) return result;
  const edge = 0.06;
  const window = opening.kind === 'window';
  const low = window ? opening.bottom : wall.base;
  const casing = (span: [number, number], a: number, b: number) => result.push(...strip('trim', opening.id, wall, span, [-0.02, 0], a, b));
  casing([from - edge, from], low, high);
  casing([to, to + edge], low, high);
  casing([from - edge, to + edge], high, Math.min(high + edge, top));
  if (window) {
    casing([from - edge, to + edge], low - edge, low);
    const bar = (span: [number, number], a: number, b: number) => result.push(...strip('trim', opening.id, wall, span, [0.01, 0.06], a, b));
    bar([from, from + 0.05], low, high);
    bar([to - 0.05, to], low, high);
    bar([from + 0.05, to - 0.05], low, low + 0.05);
    bar([from + 0.05, to - 0.05], high - 0.05, high);
    if (to - from > 1) bar([(from + to) / 2 - 0.025, (from + to) / 2 + 0.025], low + 0.05, high - 0.05);
  }
  if (opening.kind === 'door') result.push(...strip('door', opening.id, wall, [from, to], [0.01, 0.05], low + 0.01, high));
  return result;
}

/** `real` adds what the lifelike 3D view needs. `before` is the home before walls were removed, to fill the floor there. */
export function homeSolids(home: Home, { real = false, before }: { real?: boolean; before?: Home } = {}): Solid[] {
  const parts = wallParts(home);
  const longest = home.rooms.flatMap((r) => r.walls).reduce<Wall | null>((a, b) => (a && length(a) >= length(b) ? a : b), null);
  const along0 = longest ? direction(longest) : { x: 1, y: 0 };
  const under = (room: Room): Pick<Solid, 'look' | 'turn'> =>
    real ? { look: wetRoom.test(room.name) ? 'tile' : 'wood', turn: Math.atan2(along0.y, along0.x) } : {};
  const result: Solid[] = [];
  for (const room of home.rooms) {
    if (room.floor.length > 2) result.push({ ...solid('floor', room.id, room.floor, room.base - 0.05, room.base), ...under(room) });
    for (const thing of room.things) {
      const box = solid('thing', thing.id, thingCorners(thing), thing.base, thing.base + thing.height);
      result.push(real ? { ...box, piece: facing(thing, room) } : box);
    }
  }
  for (const part of parts) {
    const { wall, opening } = part;
    const [bottom, top] = [wall.base, wall.base + wall.height];
    const shape = footprint(part, parts);
    if (real) result.push(...details(part, parts, under(part.room)));
    if (!opening) {
      result.push(solid('wall', wall.id, shape, bottom, top));
      continue;
    }
    if (opening.bottom - bottom > 0.02) result.push(solid('wall', wall.id, shape, bottom, opening.bottom));
    if (top - opening.top > 0.02) result.push(solid('wall', wall.id, shape, Math.min(opening.top, top), top));
    if (part.own && opening.kind === 'window') {
      const glass = footprint({ ...part, thick: 0.03 }, parts);
      result.push(solid('glass', opening.id, glass, opening.bottom, Math.min(opening.top, top)));
    }
  }
  if (before) {
    const left = new Set(home.rooms.flatMap((r) => r.walls.map((w) => w.id)));
    const old = wallParts(before);
    for (const part of old.filter((p) => !left.has(p.wall.id))) {
      const { base } = part.room;
      result.push({ ...solid('floor', part.room.id, footprint(part, old), base - 0.05, base), ...under(part.room) });
    }
  }
  return result;
}

/** How high cut-off walls stand, in meters. Low enough to see into every room, high enough to show the doors and windows. */
export const cutHeight = 1.3;

/** The same model with everything above `cutHeight` taken off. */
export function cutOff(home: Home, solids: Solid[]): Solid[] {
  // Each floor of the building is cut at its own height.
  const bases = [...new Set(home.rooms.map((r) => r.base))];
  return solids.flatMap((s) => {
    if (s.kind === 'floor') return [s];
    const base = Math.max(...bases.filter((b) => b <= s.bottom + 0.3), Math.min(...bases));
    const top = Math.min(s.top, base + cutHeight);
    return top - s.bottom > 0.01 ? [{ ...s, top }] : [];
  });
}

export type PrintOptions = { scale: number; minWall: number };

/** Closed solids for a 3D printer, in millimeters at the chosen scale. Each floor stands beside the last. */
export function printSolids(home: Home, { scale, minWall }: PrintOptions): Solid[] {
  const k = 1000 / scale;
  const plate = 2;
  const result: Solid[] = [];
  let left = 0;
  for (const story of homeStories(home)) {
    const floor: Home = { rooms: home.rooms.filter((r) => r.story === story) };
    const parts = wallParts(floor);
    if (parts.length === 0) continue;
    const base = Math.min(...floor.rooms.map((r) => r.base));
    const thicker = (points: Point[], thick: number) => {
      // Halves of a shared wall reach a little into each other for the same reason.
      const missing = Math.max(0.008, minWall / k - thick);
      const out = times(sub(points[3], points[0]), 1 / Math.max(dist(points[0], points[3]), 1e-6));
      const push = times(out, missing / 2);
      return [sub(points[0], push), sub(points[1], push), add(points[2], push), add(points[3], push)];
    };
    const shapes = parts.map((part) => ({
      part,
      // Neighboring parts overlap a little, so the printer sees no seam.
      shape: thicker(footprint(part, parts, 0.004), part.thick),
    }));
    const box = bounds([...shapes.flatMap((s) => s.shape), ...floor.rooms.flatMap((r) => r.floor)]);
    const place = (p: Point) => ({ x: left + (p.x - box.minX) * k, y: (box.maxY - p.y) * k });
    const margin = 2;
    const width = (box.maxX - box.minX) * k;
    const depth = (box.maxY - box.minY) * k;
    result.push(solid('floor', `plate-${story}`, [
      { x: left - margin, y: -margin }, { x: left + width + margin, y: -margin },
      { x: left + width + margin, y: depth + margin }, { x: left - margin, y: depth + margin },
    ], 0, plate));
    const height = (h: number) => plate + (h - base) * k;
    for (const { part, shape } of shapes) {
      const { wall, opening } = part;
      const points = shape.map(place);
      // Walls start inside the plate, so they hold on to it.
      const foot = Math.min(height(wall.base), plate) - 1;
      const top = height(wall.base + wall.height);
      if (!opening) {
        result.push(solid('wall', wall.id, points, foot, top));
        continue;
      }
      if (opening.bottom - wall.base > 0.02) result.push(solid('wall', wall.id, points, foot, height(opening.bottom)));
      if (top - height(opening.top) > 0.5) result.push(solid('wall', wall.id, points, height(opening.top), top));
    }
    left += width + 4 * margin;
  }
  return result;
}

/** Outer size of a printed model, in millimeters. */
export function printSize(solids: Solid[]) {
  if (solids.length === 0) return { width: 0, depth: 0, height: 0 };
  const box = bounds(solids.flatMap((s) => s.points));
  return { width: box.maxX - box.minX, depth: box.maxY - box.minY, height: Math.max(...solids.map((s) => s.top)) };
}

type Vertex = [number, number, number];

/** The outside of a solid, every triangle facing outward. */
export function faces(s: Solid): [Vertex, Vertex, Vertex][] {
  const area = signedArea(s.points);
  const points = area > 0 ? s.points : [...s.points].reverse();
  const tris = area > 0 ? s.tris : s.tris.map((i) => s.points.length - 1 - i);
  const low = (p: Point): Vertex => [p.x, p.y, s.bottom];
  const high = (p: Point): Vertex => [p.x, p.y, s.top];
  const result: [Vertex, Vertex, Vertex][] = [];
  for (let i = 0; i < tris.length; i += 3) {
    const corner = [points[tris[i]], points[tris[i + 1]], points[tris[i + 2]]];
    if (cross(sub(corner[1], corner[0]), sub(corner[2], corner[1])) < 0) corner.reverse();
    result.push([high(corner[0]), high(corner[1]), high(corner[2])], [low(corner[2]), low(corner[1]), low(corner[0])]);
  }
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    result.push([low(p), low(q), high(q)], [low(p), high(q), high(p)]);
  });
  return result;
}

export function stl(solids: Solid[]): string {
  const lines = ['solid HomeOS'];
  for (const s of solids) {
    for (const [p, q, r] of faces(s)) {
      const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const size = Math.hypot(...n) || 1;
      lines.push(`facet normal ${n.map((c) => (c / size).toFixed(6)).join(' ')}`, 'outer loop');
      for (const c of [p, q, r]) lines.push(`vertex ${c.map((x) => x.toFixed(4)).join(' ')}`);
      lines.push('endloop', 'endfacet');
    }
  }
  return [...lines, 'endsolid HomeOS', ''].join('\n');
}
