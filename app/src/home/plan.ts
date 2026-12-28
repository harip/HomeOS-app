import { add, along, bounds, centroid, cross, direction, dist, dot, length, mid, nearest, rotate, sub, times, type Point } from './geometry.ts';
import { labelPoint } from './build.ts';
import { footprint, thingCorners, wallParts, wallThickness } from './solids.ts';
import type { Home, Opening, Room, Wall } from './types.ts';
import { showArea, showLength, type Units } from './units.ts';

/** Simple shapes in screen points. The same list is drawn on screen, in the PDF and in the image. */
export type Shape =
  | { t: 'poly'; p: number[]; fill?: string; stroke?: string; w?: number; dash?: boolean; open?: boolean }
  | { t: 'arc'; x: number; y: number; r: number; from: number; to: number; stroke: string; w: number }
  | { t: 'text'; x: number; y: number; text: string; size: number; color: string; bold?: boolean; angle?: number; back?: string; align?: 'left' };

export type PlanColors = {
  paper: string; floor: string; current: string; wall: string; thin: string; thing: string; thingEdge: string;
  text: string; muted: string; accent: string; onAccent: string; removed: string; pick: string;
};

export const lightPlan: PlanColors = {
  paper: '#FFFFFF', floor: '#FFFFFF', current: '#EAF2FB', wall: '#1C1C1E', thin: '#6E6E73', thing: '#F2F2F7', thingEdge: '#C7C7CC',
  text: '#1C1C1E', muted: '#6E6E73', accent: '#0066CC', onAccent: '#FFFFFF', removed: '#C41E26', pick: '#0066CC47',
};
export const darkPlan: PlanColors = {
  paper: '#1C1C1E', floor: '#FFFFFF0F', current: '#0A84FF47', wall: '#F5F5F7', thin: '#AEAEB2', thing: '#FFFFFF14', thingEdge: '#FFFFFF59',
  text: '#F5F5F7', muted: '#A1A1A6', accent: '#5CB8FF', onAccent: '#000000', removed: '#FF6961', pick: '#0A84FF66',
};

export type PlanOptions = {
  width: number;
  height: number;
  units: Units;
  colors: PlanColors;
  /** Room names and areas. */
  names?: boolean;
  /** "outer" shows the overall size, "walls" shows every wall. */
  sizes?: 'outer' | 'walls';
  /** Letters to tap, and the chosen wall. */
  letters?: boolean;
  picked?: string;
  /** The room being scanned. */
  current?: string;
  /** Points per meter. Without it, the plan fills the box. */
  scale?: number;
  added?: Set<string>;
  removed?: { a: Point; b: Point }[];
  /** Another outline to draw over this one, dashed. */
  overlay?: { a: Point; b: Point }[];
  measure?: { points: Point[]; text: string };
};

export type Plan = { shapes: Shape[]; scale: number; toHome: (p: Point) => Point; toPage: (p: Point) => Point };

const upright = (angle: number) => {
  let a = angle;
  while (a > Math.PI / 2 + 0.01) a -= Math.PI;
  while (a <= -Math.PI / 2 + 0.01) a += Math.PI;
  return a;
};

export function drawPlan(home: Home, options: PlanOptions): Plan {
  const { width, height, colors: c, units } = options;
  const parts = wallParts(home);
  const outlines = parts.map((part) => footprint(part, parts));
  const every = [...outlines.flat(), ...(options.overlay ?? []).flatMap((w) => [w.a, w.b]), ...home.rooms.flatMap((r) => r.floor)];
  if (every.length === 0) return { shapes: [], scale: 1, toHome: (p) => p, toPage: (p) => p };

  const box = bounds(every);
  const edge = options.sizes ? 34 : 8;
  const [spanX, spanY] = [Math.max(box.maxX - box.minX, 1), Math.max(box.maxY - box.minY, 1)];
  const scale = options.scale ?? Math.max(1, Math.min((width - 2 * edge) / spanX, (height - 2 * edge) / spanY));
  const center = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
  const toPage = (p: Point) => ({ x: width / 2 + (p.x - center.x) * scale, y: height / 2 + (p.y - center.y) * scale });
  const toHome = (p: Point) => ({ x: center.x + (p.x - width / 2) / scale, y: center.y + (p.y - height / 2) / scale });
  const flat = (points: Point[]) => points.map(toPage).flatMap((p) => [p.x, p.y]);
  const shapes: Shape[] = [];
  const line = (p: Point, q: Point, stroke: string, w: number, dash = false) =>
    shapes.push({ t: 'poly', p: flat([p, q]), stroke, w, dash, open: true });

  for (const room of home.rooms) {
    if (room.floor.length < 3) continue;
    const now = room.id === options.current;
    shapes.push({ t: 'poly', p: flat(room.floor), fill: now ? c.current : c.floor });
  }
  for (const room of home.rooms) {
    for (const thing of room.things) {
      const isNew = options.added?.has(thing.id);
      shapes.push({ t: 'poly', p: flat(thingCorners(thing)), fill: isNew ? c.pick : c.thing, stroke: isNew ? c.accent : c.thingEdge, w: isNew ? 1.5 : 0.8 });
    }
  }
  parts.forEach((part, i) => {
    if (part.opening) return;
    const color = part.room.id === options.current || part.wall.id === options.picked ? c.accent : c.wall;
    shapes.push({ t: 'poly', p: flat(outlines[i]), fill: color, stroke: color, w: 0.5 });
  });
  /** A door seen from both rooms is drawn once. */
  const drawn: Point[] = [];
  parts.forEach((part, i) => {
    if (!part.opening) return;
    const isNew = options.added?.has(part.opening.id);
    const ink = isNew ? c.accent : c.wall;
    if (part.opening.kind === 'window') {
      shapes.push({ t: 'poly', p: flat(outlines[i]), fill: c.paper, stroke: ink, w: 0.8 });
      const [p, q, r, s] = outlines[i];
      line(mid(p, s), mid(q, r), ink, 0.8);
    }
    if (part.opening.kind === 'door' && part.own) drawDoor(part.opening, part.wall, ink);
  });

  function drawDoor(door: Opening, wall: Wall, ink: string) {
    const middle = mid(door.a, door.b);
    if (drawn.some((p) => dist(p, middle) < 0.4)) return;
    drawn.push(middle);
    const size = dist(door.a, door.b);
    const into = wall.out.x || wall.out.y ? times(wall.out, -1) : { x: -direction(wall).y, y: direction(wall).x };
    const tip = add(door.a, times(into, size));
    line(door.a, tip, ink, 1.2);
    const d = direction(door);
    const start = Math.atan2(d.y, d.x);
    const turn = cross(d, into) > 0 ? Math.PI / 2 : -Math.PI / 2;
    const hinge = toPage(door.a);
    shapes.push({ t: 'arc', x: hinge.x, y: hinge.y, r: size * scale, from: start, to: start + turn, stroke: isInk(ink, c), w: 0.7 });
  }

  for (const w of options.removed ?? []) line(w.a, w.b, c.removed, 2, true);
  for (const w of options.overlay ?? []) line(w.a, w.b, c.accent, 2, true);

  if (options.sizes === 'outer') outerSizes();
  if (options.sizes === 'walls') home.rooms.forEach(wallSizes);
  if (options.sizes === 'walls' && !options.letters) openingSizes();
  if (options.names) {
    for (const room of home.rooms) {
      const at = toPage(labelPoint(room));
      const wide = (bounds(room.floor.length ? room.floor : [{ x: 0, y: 0 }]));
      const [across, down] = [(wide.maxX - wide.minX) * scale, (wide.maxY - wide.minY) * scale];
      if (Math.min(across, down) < 26) continue;
      const area = showArea(room.area, units);
      if (down < 48 && across > 100) {
        shapes.push({ t: 'text', x: at.x, y: at.y, text: `${room.name} · ${area}`, size: 10, bold: true, color: c.text });
        continue;
      }
      shapes.push({ t: 'text', x: at.x, y: at.y - 6, text: room.name, size: 11, bold: true, color: c.text });
      shapes.push({ t: 'text', x: at.x, y: at.y + 7, text: area, size: 10, color: c.muted });
    }
  }

  function outerSizes() {
    const inner = bounds(home.rooms.flatMap((r) => (r.floor.length ? r.floor : r.walls.flatMap((w) => [w.a, w.b]))));
    const [tl, br] = [toPage({ x: inner.minX, y: inner.minY }), toPage({ x: inner.maxX, y: inner.maxY })];
    const outside = toPage({ x: box.maxX, y: box.minY });
    const top = outside.y - 14;
    const right = outside.x + 14;
    const tick = (x: number, y: number) => shapes.push({ t: 'poly', p: [x - 3, y + 3, x + 3, y - 3], stroke: c.thin, w: 1, open: true });
    shapes.push({ t: 'poly', p: [tl.x, top, br.x, top], stroke: c.thin, w: 0.8, open: true });
    shapes.push({ t: 'poly', p: [right, tl.y, right, br.y], stroke: c.thin, w: 0.8, open: true });
    tick(tl.x, top); tick(br.x, top); tick(right, tl.y); tick(right, br.y);
    shapes.push({ t: 'text', x: (tl.x + br.x) / 2, y: top, text: showLength(inner.maxX - inner.minX, units), size: 10, color: c.muted, back: c.paper });
    shapes.push({ t: 'text', x: right, y: (tl.y + br.y) / 2, text: showLength(inner.maxY - inner.minY, units), size: 10, color: c.muted, back: c.paper, angle: -Math.PI / 2 });
  }

  function wallSizes(room: Room) {
    // Room details has space for larger sizes than a whole blueprint.
    const text = options.letters ? 12 : 8;
    const heart = room.floor.length ? centroid(room.floor) : { x: 0, y: 0 };
    for (const wall of room.walls) {
      const size = length(wall);
      if (size * scale < 24) continue;
      const middle = along(wall, size / 2);
      const into = wall.out.x || wall.out.y ? times(wall.out, -1) : times(sub(heart, middle), 1 / Math.max(dist(heart, middle), 0.01));
      const at = add(toPage(middle), times(into, text));
      const d = direction(wall);
      const typed = wall.measured !== undefined;
      shapes.push({
        t: 'text', x: at.x, y: at.y, text: showLength(size, units, typed) + (typed ? ' •' : ''), size: options.letters ? 11 : 8, bold: typed,
        color: typed ? c.text : c.muted, angle: upright(Math.atan2(d.y, d.x)), back: c.paper,
      });
    }
  }

  /** Windows are labeled outside the room, doors in the doorway. */
  function openingSizes() {
    const labeled: Point[] = [];
    for (const part of parts) {
      const { opening, wall } = part;
      if (!opening || !part.own) continue;
      const middle = mid(opening.a, opening.b);
      const size = dist(opening.a, opening.b);
      if (size * scale < 14 || labeled.some((p) => dist(p, middle) < 0.4)) continue;
      labeled.push(middle);
      const center = toPage(add(middle, times(wall.out, part.thick / 2)));
      const at = opening.kind === 'window' ? add(center, times(wall.out, (part.thick / 2) * scale + 7)) : center;
      const d = direction(wall);
      shapes.push({
        t: 'text', x: at.x, y: at.y, text: showLength(size, units), size: 6.5, color: c.muted,
        angle: upright(Math.atan2(d.y, d.x)), back: opening.kind === 'window' ? c.paper : undefined,
      });
    }
  }

  if (options.letters) {
    for (const room of home.rooms) {
      for (const wall of room.walls) {
        if (length(wall) * scale < 14) continue;
        const at = add(toPage(add(along(wall, length(wall) / 2), times(wall.out, wallThickness))), times(wall.out, 14));
        const on = wall.id === options.picked;
        const ring = Array.from({ length: 24 }, (_, i) => rotate({ x: 10, y: 0 }, (i * Math.PI) / 12)).flatMap((p) => [at.x + p.x, at.y + p.y]);
        shapes.push({ t: 'poly', p: ring, fill: on ? c.accent : c.paper, stroke: c.accent, w: 1 });
        shapes.push({ t: 'text', x: at.x, y: at.y, text: wall.label, size: 11, bold: true, color: on ? c.onAccent : c.accent });
      }
    }
  }
  if (options.measure) {
    const points = options.measure.points;
    if (points.length === 2) line(points[0], points[1], c.accent, 2.5);
    for (const p of points.map(toPage)) {
      const ring = Array.from({ length: 24 }, (_, i) => rotate({ x: 6, y: 0 }, (i * Math.PI) / 12)).flatMap((q) => [p.x + q.x, p.y + q.y]);
      shapes.push({ t: 'poly', p: ring, fill: c.paper, stroke: c.accent, w: 2.5 });
    }
    if (points.length === 2) {
      const at = toPage(mid(points[0], points[1]));
      shapes.push({ t: 'text', x: at.x, y: at.y - 16, text: options.measure.text, size: 13, bold: true, color: c.onAccent, back: c.accent });
    }
  }
  return { shapes, scale, toHome, toPage };
}

const isInk = (ink: string, c: PlanColors) => (ink === c.wall ? c.thin : ink);

/** What a tap on the plan hits: the nearest wall within reach, in meters. */
export function wallAt(home: Home, p: Point, reach: number): { room: Room; wall: Wall } | null {
  let best: { room: Room; wall: Wall; distance: number } | null = null;
  for (const room of home.rooms) {
    for (const wall of room.walls) {
      const { distance } = nearest(p, wall);
      // Beside a shared wall, take the face on the side that was tapped.
      const side = dot(sub(p, wall.a), wall.out) > 0 ? 0.02 : 0;
      if (distance <= reach && (!best || distance + side < best.distance)) best = { room, wall, distance: distance + side };
    }
  }
  return best && { room: best.room, wall: best.wall };
}
