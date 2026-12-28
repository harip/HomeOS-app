import { useSyncExternalStore } from 'react';

import { native } from '../modules/home-scanner';
import { buildHome } from './home/build.ts';
import { deleteRoom, newRoom, takeJoined, firstName, freeName } from './home/rooms.ts';
import type { Home, Space, SpaceKind } from './home/types.ts';
import type { Units } from './home/units.ts';

/*
 * Spaces live in memory and are written to spaces/<id>/space.json after every change.
 * A space that never had a room isn't written, so stopping before the first room leaves nothing behind.
 */

/** The app is light unless the person turns on dark mode. The phone's own setting doesn't count. */
type Settings = { units: Units; welcomed: boolean; dark: boolean };
type State = { spaces: Space[]; settings: Settings };

const listeners = new Set<() => void>();
let state: State = { spaces: [], settings: { units: 'feet', welcomed: false, dark: false } };

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((tell) => tell());
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};
const useStore = () => useSyncExternalStore(subscribe, () => state);

export const useSpaces = () => useStore().spaces;
export const useSpace = (id: string) => useStore().spaces.find((s) => s.id === id);
export const useSettings = () => useStore().settings;
export const getSpace = (id: string) => state.spaces.find((s) => s.id === id);

export function changeSettings(change: Partial<Settings>) {
  const settings = { ...state.settings, ...change };
  native.saveSettings(JSON.stringify(settings));
  set({ settings });
}

const newest = (spaces: Space[]) => [...spaces].sort((a, b) => b.updated.localeCompare(a.updated));

function put(space: Space) {
  // Once saved, it must also be written when its last room is undone, or that room would come back.
  if (space.rooms.length > 0 || getSpace(space.id)?.rooms.length) native.saveSpace(space.id, JSON.stringify(space));
  set({ spaces: newest([...state.spaces.filter((s) => s.id !== space.id), space]) });
}

export function changeSpace(id: string, change: (space: Space) => Space) {
  const space = getSpace(id);
  if (space) put({ ...change(space), updated: new Date().toISOString() });
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function createSpace(name: string, kind: SpaceKind): Space {
  const now = new Date().toISOString();
  const space: Space = { version: 1, id: newId(), name: freeName(name, state.spaces.map((s) => s.name)), kind, floors: 1, created: now, updated: now, done: false, rooms: [], designs: [] };
  put(space);
  return space;
}

/** Forgets a space that never got a room. */
export function dropIfEmpty(id: string) {
  if (getSpace(id)?.rooms.length === 0) set({ spaces: state.spaces.filter((s) => s.id !== id) });
}

/** Deletes a space and its files for good. Throws if the files can't be deleted, and then nothing changes. */
export function deleteSpace(id: string) {
  native.deleteSpace(id);
  set({ spaces: state.spaces.filter((s) => s.id !== id) });
}

/** Deletes a room with all its scans for good. A space without rooms goes too. */
export function deleteSavedRoom(id: string, roomId: string) {
  const space = getSpace(id);
  const room = space?.rooms.find((r) => r.id === roomId);
  if (!space || !room) return;
  if (space.rooms.length === 1) return deleteSpace(id);
  // Save the shorter list first. If the app stops here, only unused files are left behind.
  changeSpace(id, (s) => deleteRoom(s, roomId));
  native.deleteScans(id, [room.scan, ...room.others].map((s) => s.id));
  void joinRooms(id);
}

/** Asks RoomPlan to join the rooms. If that fails, the separate scans still line up, so the home stays usable. */
export async function joinRooms(id: string) {
  const whole = (space?: Space) => space?.rooms.filter((r) => !r.scan.part).map((r) => r.scan.id) ?? [];
  const scans = whole(getSpace(id));
  if (scans.length < 2) return;
  const joined = await native.mergeRooms(id, scans).catch(() => null);
  const space = getSpace(id);
  // The rooms may have changed while RoomPlan was working.
  if (joined && space && whole(space).join() === scans.join()) put(takeJoined(space, joined));
}

const homes = new WeakMap<Space['rooms'], Home>();
/** The existing home, worked out once for each version of the rooms. */
export function homeOf(space: Space): Home {
  let home = homes.get(space.rooms);
  if (!home) homes.set(space.rooms, (home = buildHome(space)));
  return home;
}

export function load() {
  const spaces = native.readSpaces().flatMap((text): Space[] => {
    try {
      const space: Space = JSON.parse(text);
      return space.rooms.length > 0 ? [space] : [];
    } catch {
      return [];
    }
  });
  const saved = native.readSettings();
  const settings: Settings = { units: native.deviceInfo().metric ? 'meters' : 'feet', welcomed: false, dark: false, ...(saved && JSON.parse(saved)) };
  set({ spaces: newest(spaces), settings });
  void importOldScans();
}

/** Brings in scans from the first phone test. The original files are only read. */
async function importOldScans() {
  for (const name of native.oldScans()) {
    const id = `old-${name}`;
    if (getSpace(id)) continue;
    const scans = await native.importOldScan(name, id).catch(() => []);
    if (scans.length === 0) continue;
    const rooms: Space['rooms'] = [];
    for (const scan of scans) rooms.push(newRoom(firstName({ rooms }, scan.label), scan));
    const { date } = scans[scans.length - 1];
    put({
      version: 1, id, name: `Scan ${name.slice(0, 10)}`, kind: 'home', floors: 1, created: date, updated: date, done: true, rooms, designs: [],
    });
    await joinRooms(id);
  }
}
