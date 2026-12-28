import { applyFixes } from './fixes.ts';
import {
  add, along, angleBetween, bounds, centroid, direction, dist, dot, inside, length, mid, nearest, rotate, signedArea, sub, times,
  type Point, type Segment,
} from './geometry.ts';
import { beside, chain, closeCorners, joinDuplicates, limits, mainAngle, squareUp, type Chain } from './tidy.ts';
import type { Home, Opening, Room, SavedRoom, ScannedWall, Space, Wall } from './types.ts';

/** Two walls that are really the two faces of one wall. `from` and `to` run along `wall`. */
export type Shared = { wall: string; other: string; from: number; to: number; gap: number };

type Draft = {
  saved: SavedRoom;
  chain: Chain;
  /** The scan's walls in chain order, to compare against. */
  raw: ScannedWall[];
  joined: number;
  squared: number;
};

function outward(wall: Segment, room: Point[]): Point {
  const d = direction(wall);
  const side = { x: d.y, y: -d.x };
  if (room.length < 3) return side;
  const clockwise = signedArea(room) > 0;
  return clockwise ? side : times(side, -1);
}

function draft(saved: SavedRoom): Draft {
  const scan = saved.joined ?? saved.scan;
  if (!saved.tidy) {
    const order = chain(scan.walls);
    // Typed lengths need corners that meet, even when nothing else is tidied.
    const fixed = Object.keys(saved.fixes).length > 0;
    const walls = fixed ? closeCorners(order.walls, order.closed) : order.walls;
    return { saved, raw: order.walls, chain: { ...order, walls }, joined: 0, squared: 0 };
  }
  const single = joinDuplicates(scan.walls);
  const order = chain(single.walls);
  const square = squareUp(order.walls, order.closed);
  return {
    saved,
    raw: order.walls,
    chain: { ...order, walls: closeCorners(square.walls, order.closed) },
    joined: single.joined,
    squared: square.squared,
  };
}

const corners = (order: Chain) => order.walls.map((w) => w.a);

/** Finds walls of different rooms that face away from each other within a few inches. */
function sharedWalls(rooms: { id: string; story: number; walls: (ScannedWall & { out: Point })[] }[]): Shared[] {
  const result: Shared[] = [];
  for (const room of rooms) {
    for (const other of rooms) {
      if (room.id === other.id || room.story !== other.story) continue;
      for (const wall of room.walls) {
        for (const facing of other.walls) {
          if (dot(wall.out, facing.out) > -0.9 || angleBetween(wall, facing) > limits.parallel) continue;
          const pair = beside(wall, facing);
          const gap = dot(pair.offset, wall.out);
          if (pair.overlap < 0.3 || Math.abs(gap) > limits.sharedGap) continue;
          result.push({ wall: wall.id, other: facing.id, from: pair.from, to: pair.to, gap });
        }
      }
    }
  }
  return result;
}

export const homeShared = (home: Home) => sharedWalls(home.rooms);

/** Where two scans run into each other by a few inches, both walls move to the middle. */
function separate(drafts: Draft[]) {
  const flat = drafts.map((d) => ({
    id: d.saved.id,
    story: d.saved.scan.story,
    walls: d.chain.walls.map((w) => ({ ...w, out: outward(w, corners(d.chain)) })),
  }));
  const shared = sharedWalls(flat);
  drafts.forEach((d, i) => {
    if (!d.saved.tidy) return;
    let moved = false;
    const walls = d.chain.walls.map((w, k) => {
      const deepest = Math.min(0, ...shared.filter((s) => s.wall === w.id).map((s) => s.gap));
      if (deepest > -0.005) return w;
      moved = true;
      const shift = times(flat[i].walls[k].out, deepest / 2);
      return { ...w, a: add(w.a, shift), b: add(w.b, shift) };
    });
    if (moved) d.chain = { ...d.chain, walls: closeCorners(walls, d.chain.closed) };
  });
  return shared;
}

/** Doors and windows stay on their wall, at the same distance from the nearer corner. */
function carry(opening: Opening, before: ScannedWall[], after: ScannedWall[]): Opening {
  const center = mid(opening.a, opening.b);
  let index = before.findIndex((w) => w.id === opening.wall);
  if (index < 0) {
    let best = 0.5;
    before.forEach((w, i) => {
      const gap = nearest(center, w).distance;
      if (gap < best && angleBetween(w, opening) < 0.35) [best, index] = [gap, i];
    });
  }
  if (index < 0) return opening;
  const [from, to] = [before[index], after[index]];
  const at = dot(sub(center, from.a), direction(from));
  const fromEnd = at > length(from) / 2;
  const middle = fromEnd ? length(to) - (length(from) - at) : at;
  const half = Math.min(dist(opening.a, opening.b), length(to)) / 2;
  const safe = Math.max(half, Math.min(length(to) - half, middle));
  const ends = [along(to, safe - half), along(to, safe + half)];
  return { ...opening, wall: to.id, a: ends[0], b: ends[1] };
}

export const letter = (index: number): string =>
  (index >= 26 ? letter(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26));

function finish(d: Draft, shared: Shared[]): Room {
  const { saved } = d;
  const scan = saved.joined ?? saved.scan;
  const anchors = new Set(shared.map((s) => s.wall));
  const fixed = applyFixes(d.chain.walls, d.chain.closed, saved.fixes, anchors);
  const walls = fixed.walls;
  const loop = walls.map((w) => w.a);
  const extras = d.chain.extras.map((w) => {
    const fix = saved.fixes[w.id];
    return fix ? { ...w, b: along(w, fix.length) } : w;
  });
  const before = [...d.raw, ...d.chain.extras];
  const after = [...walls, ...extras];
  const original = new Map(saved.scan.walls.map((w) => [w.id, length(w)]));
  const none = { x: 0, y: 0 };

  const all: Wall[] = after.map((w, i) => ({
    ...w,
    label: letter(i),
    scanned: original.get(w.id) ?? length(before[i]),
    measured: fixed.walls !== d.chain.walls || i >= walls.length ? saved.fixes[w.id]?.length : undefined,
    out: i < walls.length ? outward(w, d.chain.closed ? loop : scan.floor) : none,
  }));
  const floor = d.chain.closed ? loop : scan.floor;
  return {
    id: saved.id,
    name: saved.name,
    story: saved.scan.story,
    closed: d.chain.closed,
    walls: all,
    floor,
    openings: scan.openings.map((o) => carry(o, before, after)),
    things: scan.things,
    base: after.length ? Math.min(...after.map((w) => w.base)) : 0,
    ceiling: after.length ? Math.max(...after.map((w) => w.height)) : 0,
    area: Math.abs(signedArea(floor)),
    tidied: {
      joined: d.joined + (saved.tidy ? new Set(shared.filter((s) => d.chain.walls.some((w) => w.id === s.wall)).map((s) => s.wall)).size : 0),
      squared: d.squared,
    },
  };
}

/** Works out the existing home from its scans. The scans themselves are never changed. */
export function buildHome(space: Pick<Space, 'rooms'>): Home {
  const drafts = space.rooms.map(draft);
  const shared = separate(drafts);
  const rooms = drafts.map((d) => finish(d, shared));
  const angle = -mainAngle(rooms.flatMap((r) => r.walls));
  return { rooms: rooms.map((r) => turnRoom(r, angle)) };
}

/** Would this typed length fit with the others? */
export function fixFits(space: Space, roomId: string, wallId: string, fix: { length: number; square: boolean }) {
  const saved = space.rooms.find((r) => r.id === roomId);
  if (!saved) return false;
  const d = draft({ ...saved, fixes: { ...saved.fixes, [wallId]: fix } });
  return !applyFixes(d.chain.walls, d.chain.closed, { ...saved.fixes, [wallId]: fix }).conflict;
}

function turnRoom(room: Room, angle: number): Room {
  const turn = (p: Point) => rotate(p, angle);
  const segment = <T extends Segment>(s: T): T => ({ ...s, a: turn(s.a), b: turn(s.b) });
  return {
    ...room,
    floor: room.floor.map(turn),
    walls: room.walls.map((w) => ({ ...segment(w), out: turn(w.out) })),
    openings: room.openings.map(segment),
    things: room.things.map((t) => ({ ...t, center: turn(t.center), angle: t.angle + angle })),
  };
}

export const homeArea = (home: Home) => home.rooms.reduce((sum, r) => sum + r.area, 0);
export const homeStories = (home: Home) => [...new Set(home.rooms.map((r) => r.story))].sort((a, b) => a - b);

/** Length and width along the room's own direction, longest first. */
export function roomSize(room: Room): [number, number] {
  const angle = -mainAngle(room.walls);
  const points = room.floor.map((p) => rotate(p, angle));
  if (points.length === 0) return [0, 0];
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const sizes = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
  return sizes[0] >= sizes[1] ? [sizes[0], sizes[1]] : [sizes[1], sizes[0]];
}

/** A good place for the room's name: inside the floor, even in an L-shaped room. */
export function labelPoint(room: Room): Point {
  const center = centroid(room.floor);
  if (room.floor.length < 3 || inside(center, room.floor)) return center;
  const box = bounds(room.floor);
  let best = { point: center, space: 0 };
  for (let i = 1; i < 12; i++) {
    for (let j = 1; j < 12; j++) {
      const p = { x: box.minX + ((box.maxX - box.minX) * i) / 12, y: box.minY + ((box.maxY - box.minY) * j) / 12 };
      if (!inside(p, room.floor)) continue;
      const space = Math.min(...room.walls.map((w) => nearest(p, w).distance));
      if (space > best.space) best = { point: p, space };
    }
  }
  return best.point;
}

/** RoomPlan names walls afresh when it joins rooms. This gives each wall its first name back. */
export function keepNames(joined: { walls: ScannedWall[]; openings: Opening[] }, scan: { walls: ScannedWall[] }) {
  const taken = new Set<string>();
  const names = new Map<string, string>();
  for (const w of joined.walls) {
    let best = 0.5;
    let match: string | null = null;
    for (const old of scan.walls) {
      if (taken.has(old.id) || angleBetween(w, old) > 0.2) continue;
      const gap = dist(mid(w.a, w.b), mid(old.a, old.b));
      if (gap < best) [best, match] = [gap, old.id];
    }
    if (match) {
      taken.add(match);
      names.set(w.id, match);
    }
  }
  const walls = joined.walls.map((w) => ({ ...w, id: names.get(w.id) ?? w.id }));
  const openings = joined.openings.map((o) => ({ ...o, wall: o.wall && (names.get(o.wall) ?? o.wall) }));
  return { walls, openings };
}
