import type { Point, Segment } from './geometry.ts';

/*
 * A space has three layers, and editing never changes the first.
 *   scan      RoomScan, exactly as the phone captured it
 *   home      built from the scans by build.ts: tidied walls plus the lengths a person typed
 *   designs   copies of the home with a list of changes
 * Sizes are in meters. Heights share one zero, wherever the first scan began.
 */

export type OpeningKind = 'door' | 'window' | 'opening';
export type ScannedWall = Segment & { id: string; base: number; height: number };
export type Opening = Segment & { id: string; kind: OpeningKind; bottom: number; top: number; wall?: string };
export type Thing = {
  id: string;
  kind: string;
  center: Point;
  width: number;
  depth: number;
  height: number;
  base: number;
  angle: number;
};

export type RoomScan = {
  /** Names the files RoomPlan saved: <id>.json, <id>-raw.json and so on. */
  id: string;
  date: string;
  story: number;
  /** What RoomPlan thinks this room is, such as "kitchen". */
  label?: string;
  /** How much of the walls the camera saw, 0 to 1. */
  seen?: number;
  /** Cut out of a scan that held several rooms, so RoomPlan's own file doesn't match it. See split.ts. */
  part?: boolean;
  floor: Point[];
  walls: ScannedWall[];
  openings: Opening[];
  things: Thing[];
};

export type Fix = { length: number; square: boolean };
export type Pin = { id: string; text: string };

export type SavedRoom = {
  id: string;
  name: string;
  scan: RoomScan;
  /** The same scan after RoomPlan joined the rooms. Rebuilt whenever a room changes. */
  joined?: RoomScan;
  /** Other scans of this room, newest first. Nothing is thrown away when a scan is replaced. */
  others: RoomScan[];
  tidy: boolean;
  fixes: Record<string, Fix>;
  pins: Pin[];
};

export type Change =
  | { kind: 'remove'; ids: string[]; label: string }
  | { kind: 'opening'; opening: Opening; room: string; label: string }
  | { kind: 'thing'; thing: Thing; room: string; label: string };

export type Design = { id: string; name: string; base: Home; changes: Change[] };
export type SpaceKind = 'home' | 'room' | 'other';

export type Space = {
  version: 1;
  id: string;
  name: string;
  kind: SpaceKind;
  floors: number;
  created: string;
  updated: string;
  done: boolean;
  rooms: SavedRoom[];
  designs: Design[];
};

// The existing home, worked out from a space. Never saved, except inside a design.

export type Wall = ScannedWall & {
  /** A letter for the person, such as "A". */
  label: string;
  /** Length in the scan, before any tidying or typed size. */
  scanned: number;
  measured?: number;
  /** Direction away from the room. Zero for a wall that stands inside it. */
  out: Point;
};

export type Room = {
  id: string;
  name: string;
  story: number;
  closed: boolean;
  walls: Wall[];
  floor: Point[];
  openings: Opening[];
  things: Thing[];
  base: number;
  ceiling: number;
  area: number;
  tidied: { joined: number; squared: number };
};

export type Home = { rooms: Room[] };
