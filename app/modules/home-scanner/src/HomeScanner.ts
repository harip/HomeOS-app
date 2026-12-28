import { requireNativeModule, requireNativeView } from 'expo';
import type { ComponentType, Ref } from 'react';
import type { ColorValue, ViewProps } from 'react-native';

import type { Live } from '../../../src/home/coach';
import type { Spot } from '../../../src/home/measure';
import type { RoomScan } from '../../../src/home/types';

export type ScanEvent =
  | { type: 'locating' }
  | { type: 'started' }
  | { type: 'saving' }
  | { type: 'saved'; scan: RoomScan; warning?: string }
  | { type: 'error'; message: string; scan?: string };

export type ScannerRef = {
  /** `continuing` lines the room up with those already in the space. */
  startRoom(space: string, scan: string, continuing: boolean): Promise<void>;
  finishRoom(): Promise<void>;
  /** Saves this room in the background and begins the next straight away. */
  nextRoom(scan: string): Promise<void>;
  close(): Promise<void>;
};

type Event<T> = (event: { nativeEvent: T }) => void;

export const native = requireNativeModule<{
  deviceInfo(): { supported: boolean; metric: boolean; build: string };
  readSpaces(): string[];
  saveSpace(id: string, json: string): void;
  /** Both delete the files for good. */
  deleteSpace(id: string): void;
  deleteScans(space: string, scans: string[]): void;
  oldScans(): string[];
  importOldScan(name: string, space: string): Promise<RoomScan[]>;
  /** Apple's joining step, keyed by scan. Null when there is only one room. */
  mergeRooms(space: string, scans: string[]): Promise<Record<string, RoomScan> | null>;
  readSettings(): string | null;
  saveSettings(json: string): void;
  logFile(): string | null;
  /** Adds a line to the scan log. */
  note(message: string): void;
  /** Adds to the recording of a walk. */
  record(name: string, text: string): void;
  /** One file with the log and the newest recordings. */
  report(): Promise<string>;
  writeText(name: string, text: string): Promise<string>;
  writePdf(name: string, pages: string): Promise<string>;
  writePng(name: string, page: string): Promise<string>;
  writeModel(name: string, solids: string): Promise<string>;
}>('HomeScanner');

const view = <P>(name: string): ComponentType<ViewProps & P> => requireNativeView('HomeScanner', name);

export const HomeScannerView = view<{
  ref?: Ref<ScannerRef>;
  /** One scan goes through several rooms. */
  wholeHouse?: boolean;
  /** The phone's own light, for dark rooms. */
  light?: boolean;
  onScanEvent?: Event<ScanEvent>;
  onLive?: Event<Live & { scan?: RoomScan }>;
}>('HomeScannerView');

/** What was tapped in the 3D view: where, and which part. `kind` and `id` come from solids.ts, and are empty for a miss. */
export type Picked = Spot & { kind: string; id: string };
/** Above 1 comes closer, below 1 moves back, and 0 shows everything again. */
export type ModelRef = { zoom(by: number): Promise<void> };
/** `solids` and `line` are JSON. The line is a list of [x, y, height]. */
export const ModelView = view<{
  ref?: Ref<ModelRef>; solids: string; line?: string; still?: boolean; real?: boolean; picked?: string[]; onPick?: Event<Picked>;
}>('ModelView');
/** `shapes` is a JSON list of shapes from plan.ts. */
export const DrawingView = view<{ shapes: string }>('DrawingView');
export const GlassView = view<{ kind?: 'panel' | 'sheet' | 'camera' }>('GlassView');
export const SymbolView = view<{ name: string; size?: number; weight?: 'regular' | 'medium' | 'semibold' | 'bold'; color: ColorValue }>('SymbolView');
export const SegmentsView = view<{ labels: string[]; selected: number; onPicked: Event<{ index: number }> }>('SegmentsView');
