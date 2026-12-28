import { add, along, angleBetween, bounds, cross, crossing, direction, dist, dot, inside, length, mid, nearest, signedArea, sub, times, type Point, type Segment } from './geometry.ts';
import { labelFromThings } from './rooms.ts';
import type { RoomScan } from './types.ts';
import { crosses, gaps, looseEnds, walkedThrough, widest } from './walk.ts';

/*
 * Makes rooms out of one long scan of a whole home, after a walk. See walk.ts.
 *   1. Walls, doors, and the gaps the person walked through divide the plan into closed areas.
 *   2. An area the person walked in is a room. A shallow one beside a door is a closet.
 *   3. If someone walked where the walls don't close, the nearest loose ends are joined first.
 *   4. A narrow passage at a corner also divides rooms, because RoomPlan misses doors that stand open.
 *   5. What still doesn't close becomes a room with an estimated floor, so nothing is lost.
 */

const cell = 0.1;
/** Half the thickness a wall gets on the grid, so nothing slips through between two squares. */
const thick = 0.08;
/** Smaller areas are the space inside a wall, or a cupboard. In square meters. */
const least = 1;
/** No place in a closet is farther than this from a wall. Even a narrow hall is wider. */
const shallow = 0.39;

const across = (s: Segment, far: number) => { const d = direction(s); return { x: -d.y * far, y: d.x * far }; };

/** The same loop with fewer points, none farther than `off` from the old line. */
function simple(loop: Point[], off: number): Point[] {
  const thin = (part: Point[]): Point[] => {
    const line = { a: part[0], b: part[part.length - 1] };
    let far = 0;
    for (let i = 1; i < part.length - 1; i++) if (nearest(part[i], line).distance > nearest(part[far], line).distance) far = i;
    return nearest(part[far], line).distance <= off ? [part[0]] : [...thin(part.slice(0, far + 1)), ...thin(part.slice(far))];
  };
  const half = loop.reduce((best, p, i) => (dist(p, loop[0]) > dist(loop[best], loop[0]) ? i : best), 0);
  return half ? [...thin(loop.slice(0, half + 1)), ...thin([...loop.slice(half), loop[0]])] : loop;
}

/** The outline of one area, with its sides laid exactly on the walls. */
function outline(has: (x: number, y: number) => boolean, all: [number, number][], corner: Point, walls: Segment[]): Point[] {
  // Walk along the edge of the squares, keeping the area on the left.
  const next = new Map<string, [number, number][]>();
  const put = (x: number, y: number, x2: number, y2: number) => next.set(`${x},${y}`, [...(next.get(`${x},${y}`) ?? []), [x2, y2]]);
  for (const [x, y] of all) {
    if (!has(x, y - 1)) put(x, y, x + 1, y);
    if (!has(x + 1, y)) put(x + 1, y, x + 1, y + 1);
    if (!has(x, y + 1)) put(x + 1, y + 1, x, y + 1);
    if (!has(x - 1, y)) put(x, y + 1, x, y);
  }
  let best: Point[] = [];
  while (next.size) {
    let at = next.keys().next().value!;
    const loop: Point[] = [];
    for (let ways = next.get(at); ways?.length; ways = next.get(at)) {
      const [x, y] = ways.pop()!;
      if (!ways.length) next.delete(at);
      loop.push({ x: corner.x + x * cell, y: corner.y + y * cell });
      at = `${x},${y}`;
    }
    if (Math.abs(signedArea(loop)) > Math.abs(signedArea(best))) best = loop;
  }
  // Which wall each step runs along. Steps in a row along the same line are one side.
  const sides: Segment[] = [];
  for (const p of best) {
    const wall = walls.reduce((a, b) => (nearest(p, b).distance < nearest(p, a).distance ? b : a));
    const last = sides[sides.length - 1];
    if (!last || !(last === wall || sameLine(last, wall))) sides.push(wall);
  }
  while (sides.length > 1 && sameLine(sides[0], sides[sides.length - 1])) sides.pop();
  const points = sides.flatMap((s, i) => {
    const t = sides[(i + 1) % sides.length];
    const p = crossing(s, t);
    if (p) return [p];
    // Two walls side by side with a step between them.
    const [a, b] = [s.a, s.b].flatMap((q) => [t.a, t.b].map((r) => [q, r])).sort((m, n) => dist(m[0], m[1]) - dist(n[0], n[1]))[0];
    return [a, b];
  });
  // A corner far from the squares means the walls misled us. The squares are then good enough.
  const size = Math.abs(signedArea(best));
  const good = points.length > 2 && points.every((p) => best.some((q) => dist(p, q) < 0.6)) && Math.abs(Math.abs(signedArea(points)) / size - 1) < 0.35;
  return good ? points : simple(best, 0.16);
}
const sameLine = (s: Segment, t: Segment) => angleBetween(s, t) < 0.1 && Math.abs(nearest(mid(t.a, t.b), { a: along(s, -50), b: along(s, 50) }).distance) < 0.1;

/** The smallest shape without dents around all points. */
function hull(points: Point[]): Point[] {
  const sorted = [...points].sort((p, q) => p.x - q.x || p.y - q.y);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length > 1 && cross(sub(out[out.length - 1], out[out.length - 2]), sub(p, out[out.length - 1])) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

type End = ReturnType<typeof looseEnds>[number];

/** Goes from one loose end to the other. Homes have square corners, so both walls go on until they meet, if they can. */
function bridge(e: End, o: End, most: number): Segment[] {
  const straight = [{ a: e.p, b: o.p }];
  const ahead = (from: End, p: Point) => dot(sub(p, from.p), from.out);
  let corner = crossing({ a: e.p, b: add(e.p, e.out) }, { a: o.p, b: add(o.p, o.out) });
  // Both sides of a hall that stops: the shorter side goes on until it's level with the longer one.
  if (!corner && dot(e.out, o.out) > 0) {
    const [short, long] = ahead(e, o.p) > 0 ? [e, o] : [o, e];
    corner = add(short.p, times(short.out, ahead(short, long.p)));
  }
  if (!corner || ahead(e, corner) < -0.15 || ahead(o, corner) < -0.15) return straight;
  const legs = [{ a: e.p, b: corner }, { a: corner, b: o.p }];
  if (legs.some((l) => length(l) > most)) return straight;
  return legs.filter((l) => length(l) > 0.05);
}

/** Joins loose ends of walls, the nearest first. The person can't have walked through a join, unless it is a doorway. */
function closing(solid: Segment[], path: Point[], most: number): Segment[] {
  const ends = looseEnds(solid);
  const pairs = ends.flatMap((e, i) => ends.slice(i + 1).map((o) => ({ e, o, far: dist(e.p, o.p) })));
  const used = new Set<unknown>();
  return pairs.filter(({ e, o, far }) => e.s !== o.s && far > 0.35 && far <= most).sort((p, q) => p.far - q.far).flatMap(({ e, o }) => {
    if (used.has(e) || used.has(o)) return [];
    const free = (legs: Segment[]) => legs.every((l) => !solid.some((s) => s !== e.s && s !== o.s && crosses(l.a, l.b, s)) && !(length(l) > widest && walkedThrough(path, l)));
    const way = [bridge(e, o, most), [{ a: e.p, b: o.p }]].find(free);
    if (!way) return [];
    used.add(e).add(o);
    return way;
  });
}

/** The plan as small squares: 0 is free, -1 a wall, 1 outside, 2 and up are areas. */
function divide(solid: Segment[], path: Point[]) {
  const box = bounds([...solid.flatMap((s) => [s.a, s.b]), ...path]);
  const corner = { x: box.minX - 0.3, y: box.minY - 0.3 };
  const [wide, high] = [Math.ceil((box.maxX - box.minX + 0.6) / cell), Math.ceil((box.maxY - box.minY + 0.6) / cell)];
  if (wide * high > 400_000) return undefined;
  const grid = new Int16Array(wide * high);
  const middle = (x: number, y: number): Point => ({ x: corner.x + (x + 0.5) * cell, y: corner.y + (y + 0.5) * cell });
  for (const s of solid) {
    const b = bounds([s.a, s.b]);
    for (let x = Math.floor((b.minX - 0.2 - corner.x) / cell); x <= (b.maxX + 0.2 - corner.x) / cell; x++) {
      for (let y = Math.floor((b.minY - 0.2 - corner.y) / cell); y <= (b.maxY + 0.2 - corner.y) / cell; y++) {
        if (x >= 0 && y >= 0 && x < wide && y < high && nearest(middle(x, y), s).distance <= thick) grid[y * wide + x] = -1;
      }
    }
  }
  const areas: [number, number][][] = [];
  const fill = (x0: number, y0: number, name: number) => {
    const found: [number, number][] = [[x0, y0]];
    grid[y0 * wide + x0] = name;
    for (let i = 0; i < found.length; i++) {
      const [x, y] = found[i];
      for (const [p, q] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (p < 0 || q < 0 || p >= wide || q >= high || grid[q * wide + p] !== 0) continue;
        grid[q * wide + p] = name;
        found.push([p, q]);
      }
    }
    return found;
  };
  fill(0, 0, 1);
  for (let i = 0; i < grid.length; i++) if (grid[i] === 0) areas.push(fill(i % wide, Math.floor(i / wide), areas.length + 2));
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= wide || y >= high ? 1 : grid[y * wide + x]);
  const areaAt = (p: Point) => at(Math.floor((p.x - corner.x) / cell), Math.floor((p.y - corner.y) / cell));
  const visits = new Map<number, number>();
  for (const p of path) visits.set(areaAt(p), (visits.get(areaAt(p)) ?? 0) + 1);
  return { areas, at, areaAt, corner, middle, visits, solid };
}

type Plan = NonNullable<ReturnType<typeof divide>>;

/** The shortest ways across a passage, from a corner to the wall or corner on the other side, where the person walked. */
function passages(solid: Segment[], path: Point[]): Segment[] {
  // People walk around a pillar inside one room.
  const pillar = (s: Segment) => length(s) <= 1 && !solid.some((o) => o !== s && [s.a, s.b, o.a, o.b].some((p) => Math.max(nearest(p, s).distance, nearest(p, o).distance) < 0.35));
  const sides = solid.filter((s) => !pillar(s));
  const all = sides.flatMap((s) => [s.a, s.b]).flatMap((p) => sides.flatMap((o) => {
    const cut = { a: p, b: nearest(p, o).point };
    if (length(cut) < 0.6 || length(cut) > widest || !walkedThrough(path, cut)) return [];
    // Free all the way, and not along a wall.
    const inner = [0.25, 0.5, 0.75].map((t) => along(cut, t * length(cut)));
    return inner.every((q) => solid.every((s) => nearest(q, s).distance > 0.14)) && !solid.some((s) => crosses(along(cut, 0.1), along(cut, length(cut) - 0.1), s)) ? [cut] : [];
  }));
  const kept: Segment[] = [];
  for (const cut of all.sort((a, b) => length(a) - length(b))) if (!kept.some((k) => dist(mid(k.a, k.b), mid(cut.a, cut.b)) < 0.5)) kept.push(cut);
  return kept;
}

/** Divides the plan at passages that lead into a real room. A hall with a bend stays one hall, and a nook stays with its room. */
function atPassages(solid: Segment[], path: Point[], plan: Plan, edge: Segment[]): { cuts: Segment[]; plan: Plan } {
  let cuts = passages(solid.filter((s) => !edge.includes(s)), path);
  while (cuts.length) {
    const next = divide([...solid, ...cuts], path);
    if (!next) break;
    const size = (name: number) => next.areas[name - 2].length * cell * cell;
    const roomy = new Map<number, boolean>();
    const isRoomy = (name: number) => {
      if (!roomy.has(name)) roomy.set(name, next.areas[name - 2].some(([x, y]) => solid.every((s) => nearest(next.middle(x, y), s).distance > widest / 2)));
      return roomy.get(name)!;
    };
    const wrong = cuts.filter((c) => {
      const m = mid(c.a, c.b);
      const [one, two] = [next.areaAt(add(m, across(c, 0.25))), next.areaAt(sub(m, across(c, 0.25)))];
      return one < 2 || two < 2 || one === two || Math.min(size(one), size(two)) < 2 || !(isRoomy(one) || isRoomy(two));
    });
    if (!wrong.length) return { cuts, plan: next };
    const worst = wrong.reduce((a, b) => (length(b) > length(a) ? b : a));
    cuts = cuts.filter((c) => c !== worst);
  }
  return { cuts: [], plan };
}

/** The rooms in one scan. `path` is where the person walked, and `known` lies in rooms from an earlier walk. */
export function splitRooms(scan: RoomScan, path: Point[], known: Point[] = []): RoomScan[] {
  return cut(scan, path, known, []);
}

/** `edge` is a guess at where the last part ends, when its walls weren't seen. */
function cut(scan: RoomScan, path: Point[], known: Point[], edge: Segment[]): RoomScan[] {
  // Only gaps in the final walls count. While walls still grow, they leave gaps where no door is.
  const used = gaps(scan).filter((d) => walkedThrough(path, d));
  let solid: Segment[] = [...scan.walls, ...scan.openings.filter((o) => o.kind !== 'window'), ...used, ...edge];
  if (scan.walls.length < 3 || path.length < 2) return [scan];
  let plan = divide(solid, path);
  const joins: Segment[] = [...used, ...edge];
  for (const most of [widest, 3, 4.5]) {
    if (!plan || (plan.visits.get(1) ?? 0) <= path.length * 0.03) break;
    const more = closing(solid, path, most);
    if (!more.length) continue;
    joins.push(...more);
    solid = [...solid, ...more];
    plan = divide(solid, path);
  }
  if (!plan) return [scan];
  const narrow = atPassages(solid, path, plan, edge);
  plan = narrow.plan;
  used.push(...narrow.cuts);
  joins.push(...narrow.cuts);
  const { areas, at, areaAt, corner, middle, visits } = plan;
  for (const p of known) visits.set(areaAt(p), (visits.get(areaAt(p)) ?? 0) + 1);
  const has = (name: number) => (p: Point) => areaAt(p) === name;
  /** The part of a wall that an area touches. */
  const touching = (s: Segment, name: number): Segment | undefined => {
    const off = across(s, 0.17);
    const steps = Math.max(2, Math.ceil(length(s) / 0.05));
    const on = Array.from({ length: steps + 1 }, (_, i) => (length(s) * i) / steps).filter((t) => has(name)(add(along(s, t), off)) || has(name)(sub(along(s, t), off)));
    if (!on.length) return undefined;
    // The corners themselves lie inside the thickness of the next wall.
    const ends = [on[0] < 0.3 ? 0 : on[0] - 0.13, on[on.length - 1] > length(s) - 0.3 ? length(s) : on[on.length - 1] + 0.13];
    return ends[1] - ends[0] < 0.2 ? undefined : { a: along(s, ends[0]), b: along(s, ends[1]) };
  };
  const ways = scan.openings.filter((o) => o.kind !== 'window');

  /** Someone walks through a hall, from one door to another. The two sides of one door count once. */
  const isHall = (name: number) => {
    const doors = [...ways, ...used].filter((o) => touching(o, name)).map((o) => mid(o.a, o.b));
    return (visits.get(name) ?? 0) > 1 && doors.some((d) => dist(d, doors[0]) > 0.5);
  };
  /** Narrow all along, and much longer than wide. */
  const isLong = (squares: [number, number][]) => {
    const half = Math.max(...squares.map(([x, y]) => Math.min(...solid.map((s) => nearest(middle(x, y), s).distance))));
    return half < widest / 2 && (squares.length * cell * cell) / (2 * half) ** 2 > 1.4;
  };

  const found = areas.flatMap((squares, i): { name: number; closet: boolean }[] => {
    const name = i + 2;
    const size = squares.length * cell * cell;
    const hall = isHall(name);
    const closet = size < 4 && !hall && !squares.some(([x, y]) => solid.every((s) => nearest(middle(x, y), s).distance > shallow));
    if (!closet) return size >= least && (visits.get(name) ?? 0) > 1 ? [{ name, closet }] : [];
    // The space inside a wall is thinner still, and has no door.
    const deep = squares.some(([x, y]) => solid.every((s) => nearest(middle(x, y), s).distance > 0.2));
    return size >= 0.4 && deep && ways.some((o) => touching(o, name)) ? [{ name, closet }] : [];
  });

  const rooms = found.map(({ name, closet }): RoomScan => {
    const inHere = has(name);
    const walls = scan.walls.flatMap((w) => { const part = touching(w, name); return part ? [{ ...w, ...part }] : []; });
    const openings = scan.openings.filter((o) => {
      const m = mid(o.a, o.b);
      return [0.17, 0.3].some((far) => inHere(add(m, across(o, far))) || inHere(sub(m, across(o, far))));
    });
    const round = joins.filter((d) => touching(d, name));
    const floor = outline((x, y) => at(x, y) === name, areas[name - 2], corner, [...walls, ...openings.filter((o) => o.kind !== 'window'), ...round]);
    const things = scan.things.filter((t) => inHere(t.center) || (areaAt(t.center) === -1 && inside(t.center, floor)));
    // The missed doorway becomes an opening, so the room counts as closed when the walk goes on later.
    const foot = Math.min(...scan.walls.map((w) => w.base));
    openings.push(...narrow.cuts.flatMap((c, i) => (touching(c, name) ? [{ ...c, id: `${scan.id}-gap${i + 1}`, kind: 'opening' as const, bottom: foot, top: foot + 2 }] : [])));
    const label = closet ? 'closet' : labelFromThings({ ...scan, things }) ?? (isHall(name) && isLong(areas[name - 2]) ? 'hallway' : undefined);
    // Half as sure where the edge is a guess, so a better scan of the same room wins.
    const seen = edge.some((e) => touching(e, name)) ? (scan.seen ?? 1) / 2 : scan.seen;
    return { ...scan, seen, floor, walls, openings, things, label };
  });

  // Whatever the walls never closed around.
  const outside = path.filter(has(1));
  const taken = (s: Segment) => found.some(({ name }) => touching(s, name));
  /** In plain sight of someone who stood there, so a wall between two rooms counts for both. */
  const near = (w: Segment) => outside.some((p) => nearest(p, w).distance < 2.5 && !solid.some((s) => s.a !== w.a && crosses(p, mid(w.a, w.b), s)));
  const rest = scan.walls.filter((w) => !taken(w) || near(w));
  if (outside.length > 7 && rest.length > 1) {
    const floor = hull([...outside, ...rest.flatMap((w) => [w.a, w.b])]);
    if (!edge.length) {
      // Close it with this outline where no other room is, and cut again. Then it can't lie on top of its neighbors.
      const free = floor.flatMap((a, i): Segment[] => {
        const side = { a, b: floor[(i + 1) % floor.length] };
        const steps = Math.max(1, Math.ceil(length(side) / 0.1));
        const runs: [number, number][] = [];
        for (let k = 0; k <= steps; k++) {
          const t = (length(side) * k) / steps;
          if (areaAt(along(side, t)) > 1) continue;
          const last = runs[runs.length - 1];
          if (last && t - last[1] < 0.15) last[1] = t;
          else runs.push([t, t]);
        }
        return runs.map(([from, to]) => ({ a: along(side, from - 0.05), b: along(side, to + 0.05) }));
      });
      if (free.length) return cut(scan, path, known, free);
    }
    rooms.push({
      // Half as sure, so a better scan of the same room wins.
      ...scan, seen: (scan.seen ?? 1) / 2, floor, walls: rest, openings: scan.openings.filter((o) => !taken(o)), things: scan.things.filter((t) => areaAt(t.center) === 1 && inside(t.center, floor)), label: undefined,
    });
  }
  const good = rooms.filter((r) => r.walls.length > 1 && r.floor.length > 2);
  if (!good.length) return [scan.floor.length > 2 ? scan : { ...scan, floor: hull([...path, ...scan.walls.flatMap((w) => [w.a, w.b])]) }];
  // One room, and RoomPlan's own version of it is better than ours.
  if (good.length === 1 && scan.floor.length > 2 && Math.abs(signedArea(scan.floor)) < 1.15 * Math.abs(signedArea(good[0].floor))) return [scan];
  return good.map((room, k) => {
    const own = (id: string) => (k === 0 ? id : `${id}-${k + 1}`);
    return {
      ...room, id: own(scan.id), part: true, label: room.label ?? labelFromThings(room),
      walls: room.walls.map((w) => ({ ...w, id: own(w.id) })),
      openings: room.openings.map((o) => ({ ...o, id: own(o.id), wall: o.wall && own(o.wall) })),
      things: room.things.map((t) => ({ ...t, id: own(t.id) })),
    };
  });
}
