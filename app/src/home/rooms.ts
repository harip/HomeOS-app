import { keepNames } from './build.ts';
import { signedArea } from './geometry.ts';
import { findDouble, overlapToSettle } from './overlap.ts';
import type { RoomScan, SavedRoom, Space } from './types.ts';

/*
 * Changes to a space's rooms. No scan is ever altered here, and only deleteRoom throws one away.
 * Whenever the set of scans changes, RoomPlan's joined copies are out of date, so they are cleared.
 */

export const roomTypes = ['Office', 'Bedroom', 'Kitchen', 'Living room', 'Dining room', 'Bathroom'];

const labels: Record<string, string> = {
  livingRoom: 'Living room', bedroom: 'Bedroom', bathroom: 'Bathroom', kitchen: 'Kitchen', diningRoom: 'Dining room', closet: 'Closet', hallway: 'Hallway', garage: 'Garage',
};
/** Some things stand in only one kind of room. */
const tells: Record<string, string> = {
  bed: 'bedroom', toilet: 'bathroom', bathtub: 'bathroom', stove: 'kitchen', oven: 'kitchen', refrigerator: 'kitchen', dishwasher: 'kitchen', sofa: 'livingRoom',
};
/** A kitchen with a sofa is still a kitchen, so the order above counts. */
export const labelFromThings = (scan: RoomScan) => tells[Object.keys(tells).find((kind) => scan.things.some((t) => t.kind === kind)) ?? ''];

export const suggestedType = (label?: string): string | null => (label && labels[label]) ?? null;

/** "Bedroom", then "Bedroom 2". */
export function freeName(wanted: string, taken: string[]) {
  if (!taken.includes(wanted)) return wanted;
  let n = 2;
  while (taken.includes(`${wanted} ${n}`)) n++;
  return `${wanted} ${n}`;
}

export function firstName(space: Pick<Space, 'rooms'>, label?: string) {
  const type = suggestedType(label);
  const taken = space.rooms.map((r) => r.name);
  if (type) return freeName(type, taken);
  let n = space.rooms.length + 1;
  while (taken.includes(`Room ${n}`)) n++;
  return `Room ${n}`;
}

const fresh = (rooms: SavedRoom[]) => rooms.map((r) => ({ ...r, joined: undefined }));

export const newRoom = (name: string, scan: RoomScan): SavedRoom => ({
  id: scan.id, name, scan, others: [], tidy: true, fixes: {}, pins: [],
});

export const addRoom = (space: Space, room: SavedRoom): Space => ({ ...space, rooms: fresh([...space.rooms, room]) });
export const removeRoom = (space: Space, id: string): Space => ({ ...space, rooms: fresh(space.rooms.filter((r) => r.id !== id)) });

/** Takes a room out for good, also from the designs, which hold their own copy of the home. */
export const deleteRoom = (space: Space, id: string): Space => ({
  ...removeRoom(space, id),
  designs: space.designs.map((d) => ({
    ...d,
    base: { ...d.base, rooms: d.base.rooms.filter((r) => r.id !== id) },
    changes: d.changes.filter((c) => c.kind === 'remove' || c.room !== id),
  })),
});

export const changeRoom = (space: Space, id: string, change: (room: SavedRoom) => SavedRoom): Space => ({
  ...space, rooms: space.rooms.map((r) => (r.id === id ? change(r) : r)),
});

/** Moves a new scan into a room that was scanned before. The other scan is kept with it. */
export function mergeDouble(space: Space, newId: string, oldId: string, use: 'new' | 'old'): Space {
  const added = space.rooms.find((r) => r.id === newId);
  if (!added || newId === oldId) return space;
  const next = changeRoom(space, oldId, (old) =>
    use === 'new' ? { ...old, scan: added.scan, others: [old.scan, ...old.others] } : { ...old, others: [added.scan, ...old.others] });
  return removeRoom(next, newId);
}

/** For whole house mode: a room walked twice keeps the scan that saw more, or the one with typed lengths. */
export function settleDouble(space: Space, newId: string): Space {
  const added = space.rooms.find((r) => r.id === newId);
  const old = added && findDouble(added.scan, space.rooms.filter((r) => r !== added), overlapToSettle);
  if (!added || !old) return space;
  const better = Object.keys(old.fixes).length === 0 && (added.scan.seen ?? 1) > (old.scan.seen ?? 1);
  return mergeDouble(space, newId, old.id, better ? 'new' : 'old');
}

/** Lengths typed for a scan stay with its walls, so they return when that scan does. */
export function switchScan(space: Space, id: string, scanId: string): Space {
  const next = changeRoom(space, id, (r) => {
    const scan = r.others.find((s) => s.id === scanId);
    return scan ? { ...r, scan, others: [r.scan, ...r.others.filter((s) => s !== scan)] } : r;
  });
  return { ...next, rooms: fresh(next.rooms) };
}

/** Takes in RoomPlan's joined rooms. A room that no longer looks like its scan keeps the scan. */
export function takeJoined(space: Space, joined: Record<string, RoomScan>): Space {
  return {
    ...space,
    rooms: space.rooms.map((room) => {
      const result = joined[room.scan.id];
      if (!result || result.floor.length < 3) return { ...room, joined: undefined };
      // Never let RoomPlan's copy bring back what was cut out of a scan.
      if (Math.abs(signedArea(result.floor)) > 1.3 * Math.abs(signedArea(room.scan.floor))) return { ...room, joined: undefined };
      const named = keepNames(result, room.scan);
      const known = new Set(room.scan.walls.map((w) => w.id));
      const matched = named.walls.filter((w) => known.has(w.id)).length;
      if (matched < room.scan.walls.length / 2) return { ...room, joined: undefined };
      return { ...room, joined: { ...result, ...named } };
    }),
  };
}
