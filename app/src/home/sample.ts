import { rotate, type Point } from './geometry.ts';
import type { Opening, OpeningKind, RoomScan, SavedRoom, Space, Thing } from './types.ts';

/** A made-up home, used for the welcome picture, tests and the Simulator. */

type Side = 'top' | 'right' | 'bottom' | 'left';
type Box = [left: number, top: number, right: number, bottom: number];
type Hole = [kind: OpeningKind, side: Side, from: number, to: number];
type Piece = [kind: string, left: number, top: number, right: number, bottom: number, height: number];

const tilt = 0.3;
const turn = (x: number, y: number): Point => rotate({ x, y }, tilt);

export function sampleScan(id: string, label: string, box: Box, holes: Hole[], pieces: Piece[], height = 2.59): RoomScan {
  const [l, t, r, b] = box;
  const corner: Record<Side, [Point, Point]> = {
    top: [{ x: l, y: t }, { x: r, y: t }],
    right: [{ x: r, y: t }, { x: r, y: b }],
    bottom: [{ x: r, y: b }, { x: l, y: b }],
    left: [{ x: l, y: b }, { x: l, y: t }],
  };
  const sides = Object.keys(corner) as Side[];
  const tops = { door: 2.03, opening: 2.1, window: 2.1 };
  return {
    id,
    date: '2026-12-27T15:00:00.000Z',
    story: 0,
    label,
    floor: sides.map((s) => turn(corner[s][0].x, corner[s][0].y)),
    walls: sides.map((s) => {
      const [p, q] = corner[s];
      return { id: `${id}-${s}`, a: turn(p.x, p.y), b: turn(q.x, q.y), base: 0, height };
    }),
    openings: holes.map(([kind, side, from, to], i): Opening => {
      const [p] = corner[side];
      const flat = side === 'top' || side === 'bottom';
      return {
        id: `${id}-${kind}-${i}`,
        kind,
        wall: `${id}-${side}`,
        a: flat ? turn(from, p.y) : turn(p.x, from),
        b: flat ? turn(to, p.y) : turn(p.x, to),
        bottom: kind === 'window' ? 0.9 : 0,
        top: tops[kind],
      };
    }),
    things: pieces.map(([kind, x1, y1, x2, y2, high], i): Thing => ({
      id: `${id}-thing-${i}`,
      kind,
      center: turn((x1 + x2) / 2, (y1 + y2) / 2),
      width: x2 - x1,
      depth: y2 - y1,
      height: high,
      base: 0,
      angle: tilt,
    })),
  };
}

const saved = (name: string, scan: RoomScan): SavedRoom => ({
  id: scan.id, name, scan, others: [], tidy: true, fixes: {}, pins: [],
});

const g = 0.06;
const kitchen = sampleScan('kitchen', 'kitchen', [5.24 + g, 0, 8.99, 3.11 - g],
  [['window', 'top', 6.4, 7.92], ['door', 'left', 1.83, 2.65]],
  [['storage', 5.42, 0.12, 8.8, 0.73, 0.9], ['storage', 8.23, 0.79, 8.81, 1.83, 0.9], ['table', 6.4, 1.71, 7.31, 2.5, 0.75]]);

export const sampleSpace: Space = {
  version: 1,
  id: 'sample',
  name: 'Sample home',
  kind: 'home',
  floors: 1,
  created: '2026-12-27T15:00:00.000Z',
  updated: '2026-12-27T15:00:00.000Z',
  done: true,
  designs: [],
  rooms: [
    { ...saved('Kitchen', kitchen), pins: [{ id: 'pin', text: 'Gas shut-off under sink' }] },
    saved('Living room', sampleScan('living', 'livingRoom', [0, 0, 5.24 - g, 3.96 - g],
      [['window', 'top', 1.22, 3.05], ['window', 'left', 0.91, 2.74], ['door', 'bottom', 3.2, 3.96]],
      [['sofa', 0.37, 0.37, 2.56, 1.28, 0.8], ['table', 0.98, 1.83, 2.07, 2.44, 0.42], ['television', 3.2, 0.37, 4.72, 0.79, 0.6]])),
    saved('Entry', sampleScan('entry', 'unidentified', [5.24 + g, 3.11 + g, 8.99, 3.96 - g],
      [['door', 'right', 3.2, 3.8], ['opening', 'left', 3.2, 3.86]], [])),
    saved('Bedroom', sampleScan('bedroom', 'bedroom', [0, 3.96 + g, 4.12 - g, 7.53],
      [['window', 'left', 4.88, 6.4], ['door', 'top', 3.2, 3.96]],
      [['bed', 0.3, 4.72, 2.26, 6.86, 0.6], ['storage', 2.62, 7.01, 3.51, 7.35, 0.9]])),
    saved('Bath', sampleScan('bath', 'bathroom', [4.12 + g, 3.96 + g, 5.94 - g, 7.53],
      [['window', 'bottom', 4.57, 5.33], ['door', 'top', 4.45, 5.15]],
      [['bathtub', 4.27, 6.4, 5.79, 7.35, 0.55], ['toilet', 4.3, 4.15, 4.88, 4.76, 0.45]])),
    saved('Office', sampleScan('office', 'unidentified', [5.94 + g, 3.96 + g, 8.99, 7.53],
      [['window', 'bottom', 6.86, 8.23], ['door', 'top', 7.01, 7.8]],
      [['table', 7.47, 4.15, 8.81, 4.88, 0.75], ['storage', 6.07, 6.71, 7.01, 7.35, 1.9]])),
  ],
};
