import { homeShared } from './build.ts';
import { add, along, direction, dist, dot, length, nearest, sub, times, type Point } from './geometry.ts';
import { thingCorners } from './solids.ts';
import type { Change, Design, Home, OpeningKind, Room, Thing, Wall } from './types.ts';

/** The home with a design's changes. The design keeps its own copy, so a new scan never alters it. */
export function applyDesign(design: Design): Home {
  const gone = new Set(design.changes.flatMap((c) => (c.kind === 'remove' ? c.ids : [])));
  return {
    rooms: design.base.rooms.map((room) => ({
      ...room,
      walls: room.walls.filter((w) => !gone.has(w.id)),
      closed: room.closed && !room.walls.some((w) => gone.has(w.id)),
      openings: [
        ...room.openings,
        ...design.changes.flatMap((c) => (c.kind === 'opening' && c.room === room.id ? [c.opening] : [])),
      ].filter((o) => !gone.has(o.id) && !(o.wall && gone.has(o.wall))),
      things: [
        ...room.things,
        ...design.changes.flatMap((c) => (c.kind === 'thing' && c.room === room.id ? [c.thing] : [])),
      ].filter((t) => !gone.has(t.id)),
    })),
  };
}

export const addedIds = (design: Design) =>
  new Set(design.changes.flatMap((c) => (c.kind === 'opening' ? [c.opening.id] : c.kind === 'thing' ? [c.thing.id] : [])));

export function removedWalls(design: Design) {
  const gone = new Set(design.changes.flatMap((c) => (c.kind === 'remove' ? c.ids : [])));
  return design.base.rooms.flatMap((r) => r.walls.filter((w) => gone.has(w.id)));
}

/** The wall that was tapped in 3D, by its own id or that of a door or window in it. */
export function wallById(home: Home, id: string): { room: Room; wall: Wall } | null {
  for (const room of home.rooms) {
    const wall = room.walls.find((w) => w.id === (room.openings.find((o) => o.id === id)?.wall ?? id));
    if (wall) return { room, wall };
  }
  return null;
}

/** Both faces of a shared wall go together. */
export function removeWall(home: Home, room: Room, wall: Wall): Change {
  const others = homeShared(home).filter((s) => s.wall === wall.id).map((s) => s.other);
  const names = home.rooms.filter((r) => r.walls.some((w) => others.includes(w.id))).map((r) => r.name);
  const label = names.length ? `Wall removed between ${room.name} and ${names.join(' and ')}` : `Wall ${wall.label} removed in ${room.name}`;
  return { kind: 'remove', ids: [wall.id, ...others], label };
}

const openingSizes: Record<OpeningKind, { width: number; bottom: number; top: number }> = {
  door: { width: 0.81, bottom: 0, top: 2.03 },
  window: { width: 1.2, bottom: 0.9, top: 2.1 },
  opening: { width: 1.2, bottom: 0, top: 2.1 },
};

/** Puts a new door or window where the wall was tapped, or null if it doesn't fit there. */
export function addOpening(room: Room, wall: Wall, tap: Point, kind: OpeningKind, id: string): Change | null {
  const size = openingSizes[kind];
  const at = dot(sub(tap, wall.a), direction(wall));
  const half = size.width / 2;
  if (length(wall) < size.width + 0.1) return null;
  const middle = Math.max(half + 0.05, Math.min(length(wall) - half - 0.05, at));
  const taken = room.openings.some((o) => {
    if (o.wall !== wall.id) return false;
    const ends = [o.a, o.b].map((p) => dot(sub(p, wall.a), direction(wall)));
    return Math.min(Math.max(...ends), middle + half) > Math.max(Math.min(...ends), middle - half);
  });
  if (taken) return null;
  const opening = {
    id, kind, wall: wall.id, a: along(wall, middle - half), b: along(wall, middle + half),
    bottom: wall.base + size.bottom, top: Math.min(wall.base + size.top, wall.base + wall.height - 0.05),
  };
  return { kind: 'opening', opening, room: room.id, label: `${kind === 'door' ? 'Door' : 'Window'} added in ${room.name}` };
}

/** Lines a new piece up with the nearest wall and moves it off the walls, so it stands inside the room. */
export function placeThing(room: Room, piece: (typeof furniture)[number], at: Point, id: string): Thing {
  const walls = room.walls.filter((w) => w.out.x !== 0 || w.out.y !== 0);
  const near = [...walls].sort((a, b) => dist(nearest(at, a).point, at) - dist(nearest(at, b).point, at))[0];
  const line = near ? direction(near) : { x: 1, y: 0 };
  const thing: Thing = {
    id, kind: piece.name, center: at, base: room.base, angle: Math.atan2(line.y, line.x),
    width: piece.width, depth: piece.depth, height: piece.height,
  };
  // Twice, because moving off one wall can push it into the next.
  for (const wall of [...walls, ...walls]) {
    const t = dot(sub(thing.center, wall.a), direction(wall));
    if (t < 0 || t > length(wall)) continue;
    const over = Math.max(...thingCorners(thing).map((p) => dot(sub(p, wall.a), wall.out))) + 0.02;
    // A wall further out than the piece itself belongs to another part of the room.
    if (over > 0 && over < piece.width + piece.depth) thing.center = add(thing.center, times(wall.out, -over));
  }
  return thing;
}

export const furniture: { name: string; width: number; depth: number; height: number }[] = [
  { name: 'Island', width: 1.22, depth: 0.61, height: 0.91 },
  { name: 'Table', width: 1.5, depth: 0.9, height: 0.75 },
  { name: 'Sofa', width: 2.1, depth: 0.9, height: 0.8 },
  { name: 'Bed', width: 1.53, depth: 2.03, height: 0.6 },
  { name: 'Desk', width: 1.4, depth: 0.7, height: 0.75 },
  { name: 'Cabinet', width: 0.9, depth: 0.45, height: 1.8 },
];
