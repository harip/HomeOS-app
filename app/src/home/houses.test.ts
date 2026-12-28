import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dist, inside, rotate, signedArea, type Point, type Segment } from './geometry.ts';
import { addWalk, isOpen } from './resume.ts';
import { looksIn } from './sight.ts';
import { splitRooms } from './split.ts';
import type { Opening, RoomScan, ScannedWall, Space } from './types.ts';
import { follow, newWalk } from './walk.ts';

/*
 * Walks a pretend phone through whole houses. The live scan here has the faults we expect from RoomPlan:
 * missed doors, gaps where a door is, and rooms that are only partly scanned.
 * These faults are our guesses, not recordings from a phone.
 */

type Box = [l: number, t: number, r: number, b: number];
type Door = { at: Point; upright: boolean; wide: number };
type House = { rooms: Record<string, Box>; doors: Door[]; /** Room, or a door by its number. */ way: (string | number)[] };
type Fault = {
  name: string;
  /** How a doorway shows up in the scan. */
  door: 'door' | 'wall' | 'gap';
  noFloor?: boolean;
  /** Walls grow bit by bit, so they have loose ends for a while. */
  grows?: boolean;
};

const faults: Fault[] = [
  { name: 'doors found', door: 'door' },
  { name: 'doors missed', door: 'wall' },
  { name: 'gap in the wall', door: 'gap' },
  { name: 'gap, no floor', door: 'gap', noFloor: true },
  { name: 'walls grow', door: 'door', grows: true },
  { name: 'walls grow, gap', door: 'gap', grows: true },
];

const houses: Record<string, House> = {
  'bedroom straight into another room': {
    rooms: { bed: [0, 0, 4, 4], next: [4.12, 0, 8, 4] },
    doors: [{ at: { x: 4.06, y: 1 }, upright: true, wide: 0.8 }],
    way: ['bed', 0, 'next'],
  },
  'narrow hall with rooms off it': {
    rooms: { bed: [0, 0, 4, 4], hall: [0, 4.12, 9, 5.2], bath: [4.12, 0, 6.5, 4], living: [0, 5.32, 9, 10] },
    doors: [{ at: { x: 3, y: 4.06 }, upright: false, wide: 0.8 }, { at: { x: 5.5, y: 4.06 }, upright: false, wide: 0.7 }, { at: { x: 7.5, y: 5.26 }, upright: false, wide: 1.2 }],
    way: ['bed', 0, 'hall', 1, 'bath', 1, 'hall', 2, 'living'],
  },
  'door in the corner': {
    rooms: { bed: [0, 0, 4, 4], next: [4.12, 0, 8, 4] },
    doors: [{ at: { x: 4.06, y: 0.42 }, upright: true, wide: 0.8 }],
    way: ['bed', 0, 'next'],
  },
  'wide arch': {
    rooms: { dining: [0, 0, 4, 5], living: [4.12, 0, 9, 5] },
    doors: [{ at: { x: 4.06, y: 2.5 }, upright: true, wide: 1.7 }],
    way: ['dining', 0, 'living'],
  },
  'small bathroom off a bedroom, and back': {
    rooms: { bed: [0, 0, 4.5, 4], bath: [4.62, 0, 6.4, 2.4], study: [0, 4.12, 4.5, 7] },
    doors: [{ at: { x: 4.56, y: 1 }, upright: true, wide: 0.7 }, { at: { x: 1, y: 4.06 }, upright: false, wide: 0.8 }],
    way: ['bed', 0, 'bath', 0, 'bed', 1, 'study'],
  },
};

/** Houses don't line up with the phone's own directions. */
const tilt = 0.4;
const turned = (p: Point) => rotate(p, tilt);
const turnedScan = (s: RoomScan): RoomScan => ({
  ...s, floor: s.floor.map(turned), walls: s.walls.map((w) => ({ ...w, a: turned(w.a), b: turned(w.b) })),
  openings: s.openings.map((o) => ({ ...o, a: turned(o.a), b: turned(o.b) })),
});

const middle = ([l, t, r, b]: Box): Point => ({ x: (l + r) / 2, y: (t + b) / 2 });
const corners = ([l, t, r, b]: Box): Point[] => [{ x: l, y: t }, { x: r, y: t }, { x: r, y: b }, { x: l, y: b }];
const within = (p: Point, [l, t, r, b]: Box, by = 0) => p.x > l - by && p.x < r + by && p.y > t - by && p.y < b + by;

/** One room as the live scan would show it. */
function parts(name: string, box: Box, doors: Door[], fault: Fault) {
  const walls: ScannedWall[] = [];
  const openings: Opening[] = [];
  corners(box).forEach((a, i, all) => {
    const b = all[(i + 1) % 4];
    const upright = a.x === b.x;
    const here = doors.filter((d) => d.upright === upright && Math.abs(upright ? d.at.x - a.x : d.at.y - a.y) < 0.1 && within(d.at, box, 0.1));
    const put = (s: Segment, k: string) => { if (dist(s.a, s.b) > 0.15) walls.push({ ...s, id: `${name}-${i}${k}`, base: 0, height: 2.5 }); };
    const ends = (d: Door): Segment => {
      const way = Math.sign(upright ? b.y - a.y : b.x - a.x) * (d.wide / 2);
      return upright ? { a: { x: a.x, y: d.at.y - way }, b: { x: a.x, y: d.at.y + way } } : { a: { x: d.at.x - way, y: a.y }, b: { x: d.at.x + way, y: a.y } };
    };
    here.sort((d, e) => dist(a, d.at) - dist(a, e.at));
    if (fault.door !== 'gap') put({ a, b }, '');
    else {
      let from = a;
      here.forEach((d, k) => { put({ a: from, b: ends(d).a }, `.${k}`); from = ends(d).b; });
      put({ a: from, b }, '.end');
    }
    if (fault.door === 'door') here.forEach((d, k) => openings.push({ ...ends(d), id: `${name}-${i}-door${k}`, kind: 'door', bottom: 0, top: 2 }));
  });
  return { walls, openings };
}

/** Looks around each room in turn while the walls of that room appear bit by bit. Everything lands in one scan. */
function walkThrough(house: House, fault: Fault, last = 1) {
  const visits = house.way.filter((w) => typeof w === 'string');
  const stops = house.way.flatMap((w): { p: Point; room?: string }[] => {
    if (typeof w === 'number') return [{ p: house.doors[w].at }];
    const box = house.rooms[w];
    const m = middle(box);
    const [rx, ry] = [Math.max(0.15, (box[2] - box[0]) / 2 - 0.8), Math.max(0.1, (box[3] - box[1]) / 2 - 0.8)];
    return [m, { x: m.x - rx, y: m.y - ry }, { x: m.x + rx, y: m.y - ry }, { x: m.x + rx, y: m.y + ry }, { x: m.x - rx, y: m.y + ry }, m].map((p) => ({ p, room: w }));
  });
  const shown = new Map<string, number>();
  let walk = newWalk();
  let live: RoomScan | undefined;
  let wobble = 0;
  for (let i = 1; i < stops.length; i++) {
    const [p, q] = [stops[i - 1].p, stops[i].p];
    const steps = Math.max(1, Math.ceil(dist(p, q) / 0.2));
    for (let k = 1; k <= steps; k++) {
      const shake = 0.03 * Math.sin(++wobble * 2.4);
      const flat = { x: p.x + ((q.x - p.x) * k) / steps + shake, y: p.y + ((q.y - p.y) * k) / steps - shake };
      const now = stops[i].room;
      if (now) shown.set(now, Math.min(1, (shown.get(now) ?? 0) + (fault.grows ? 0.08 : 1)));
      const all = [...shown].map(([n, part]) => {
        const { walls, openings } = parts(n, house.rooms[n], house.doors, fault);
        // The last room may be left before all its walls are found.
        const some = n === visits[visits.length - 1] ? walls.slice(0, Math.ceil(walls.length * last)) : walls;
        return { openings, walls: some.map((w) => ({ ...w, b: { x: w.a.x + (w.b.x - w.a.x) * part, y: w.a.y + (w.b.y - w.a.y) * part } })) };
      });
      const boxes = [...shown.keys()].map((n) => house.rooms[n]);
      const floor = corners([Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))]);
      live = turnedScan({ id: 'all', date: '', story: 0, seen: 0.9, floor: fault.noFloor ? [] : floor, walls: all.flatMap((a) => a.walls), openings: all.flatMap((a) => a.openings), things: [] });
      const next = follow(walk, { ...turned(flat), up: 1.4 }, { scan: live });
      assert.equal(next.stop, undefined);
      walk = next.walk;
    }
  }
  return splitRooms(live!, walk.path);
}

/** Every room is found once, at its real size. */
function check(house: House, fault: Fault) {
  const rooms = walkThrough(house, fault);
  const names = Object.keys(house.rooms);
  assert.equal(rooms.length, names.length, `${rooms.length} rooms instead of ${names.length}`);
  for (const [n, box] of Object.entries(house.rooms)) {
    const found = rooms.filter((r) => inside(turned(middle(box)), r.floor));
    assert.equal(found.length, 1, `${n} found ${found.length} times`);
    const wrong = Math.abs(signedArea(found[0].floor)) / ((box[2] - box[0]) * (box[3] - box[1])) - 1;
    assert.ok(Math.abs(wrong) < 0.07, `${n} is off by ${Math.round(wrong * 100)}%`);
  }
}

for (const [name, house] of Object.entries(houses)) {
  for (const fault of faults) test(`${name}: ${fault.name}`, () => check(house, fault));
  test(`${name}: last room half scanned`, () => {
    for (const part of [0.75, 0.5]) {
      for (const fault of faults) {
        const rooms = walkThrough(house, fault, part);
        const names = Object.keys(house.rooms);
        assert.equal(rooms.length, names.length, `${fault.name}, ${part}: ${rooms.length} rooms`);
        // The rooms that were scanned well must not suffer.
        const visits = house.way.filter((w) => typeof w === 'string');
        for (const n of names.filter((n) => n !== visits[visits.length - 1])) {
          const [l, t, r, b] = house.rooms[n];
          const found = rooms.find((x) => inside(turned(middle(house.rooms[n])), x.floor));
          assert.ok(found && Math.abs(Math.abs(signedArea(found.floor)) / ((r - l) * (b - t)) - 1) < 0.07, `${fault.name}, ${part}: ${n} changed size`);
        }
      }
    }
  });
}

test('three rooms in a row, in hundreds of sizes', () => {
  // The same made-up numbers every time.
  let seed = 7;
  const random = (from: number, to: number) => from + (to - from) * ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const bad: string[] = [];
  let count = 0;
  for (let i = 0; i < 60; i++) {
    const [a, b, c] = [random(2.4, 4.5), random(1.2, 3), random(2.4, 4)];
    const deep = random(2.6, 6);
    const thick = random(0.08, 0.3);
    const [x1, x2] = [a + thick, a + thick + b];
    const house: House = {
      rooms: { one: [0, 0, a, deep], two: [x1, 0, x2, deep], three: [x2 + thick, 0, x2 + thick + c, deep] },
      doors: [a + thick / 2, x2 + thick / 2].map((x) => {
        const wide = random(0.65, 1.6);
        return { at: { x, y: random(wide / 2 + 0.05, deep - wide / 2 - 0.05) }, upright: true, wide };
      }),
      way: ['one', 0, 'two', 1, 'three'],
    };
    for (const fault of faults) {
      count++;
      try { check(house, fault); } catch (e) { bad.push(`${i} ${fault.name}: ${(e as Error).message}`); }
    }
  }
  assert.deepEqual(bad, [], `${bad.length} of ${count} walks went wrong`);
});

/** Walks along these points in one room and looks at the result. */
const paced = (points: number[][]) => points.slice(1).flatMap(([x, y], i) => Array.from({ length: 10 }, (_, k) => ({ x: points[i][0] + ((x - points[i][0]) * k) / 10, y: points[i][1] + ((y - points[i][1]) * k) / 10 })));
const wall = (id: string, x1: number, y1: number, x2: number, y2: number): ScannedWall => ({ id, a: { x: x1, y: y1 }, b: { x: x2, y: y2 }, base: 0, height: 2.5 });

test('an L-shaped room with a pillar stays one room', () => {
  const floor = [[0, 0], [6, 0], [6, 3], [3, 3], [3, 7], [0, 7]].map(([x, y]) => ({ x, y }));
  const walls = [...floor.map((p, i) => wall(`${i}`, p.x, p.y, floor[(i + 1) % 6].x, floor[(i + 1) % 6].y)), wall('pillar', 1.4, 3.5, 1.7, 3.5)];
  const scan: RoomScan = { id: 'l', date: '', story: 0, floor, walls, openings: [], things: [] };
  assert.deepEqual(splitRooms(scan, paced([[1, 1], [5, 1], [1, 2], [0.7, 4], [2.3, 4], [2.3, 6], [1, 1]])), [scan]);
});

test('a very narrow hall between two rooms is not a closet', () => {
  const house: House = {
    rooms: { bed: [0, 0, 3, 3], hall: [0, 3.12, 3, 3.87], study: [0, 3.99, 3, 7] },
    doors: [{ at: { x: 1, y: 3.06 }, upright: false, wide: 0.8 }, { at: { x: 2, y: 3.93 }, upright: false, wide: 0.8 }],
    way: ['bed', 0, 'hall', 1, 'study'],
  };
  for (const fault of [faults[0], faults[2]]) assert.deepEqual(walkThrough(house, fault).map((r) => r.label), [undefined, 'hallway', undefined], fault.name);
});

test('continuing completes the hall that was left halfway', () => {
  const openings: Opening[] = [{ id: 'd', kind: 'door', a: { x: 1, y: 4 }, b: { x: 1.8, y: 4 }, bottom: 0, top: 2 }];
  const bed = [wall('b1', 0, 0, 4, 0), wall('b2', 4, 0, 4, 4), wall('b3', 4, 4, 0, 4), wall('b4', 0, 4, 0, 0)];
  const base = { date: '', story: 0, floor: [], things: [], seen: 0.9 };
  const first: RoomScan = { ...base, id: 'one', openings, walls: [...bed, wall('h1', 0.8, 4.1, 0.8, 6), wall('h2', 2, 4.1, 2, 6)] };
  const empty = { id: 's', name: 's', kind: 'home', created: '', updated: '', rooms: [], designs: [] } as unknown as Space;
  const walk1 = paced([[2, 2], [1, 1], [3, 3], [1.4, 3], [1.4, 5], [1.4, 5.6]]);
  const before = addWalk(empty, first, walk1, () => undefined);
  assert.deepEqual(before.rooms.map((r) => isOpen(r.scan)), [false, true]);
  const hall = before.rooms[1];

  // The phone finds its place again 4 cm off, and the hall turns out to lead to another room.
  const off = (w: ScannedWall): ScannedWall => ({ ...w, a: { x: w.a.x + 0.04, y: w.a.y }, b: { x: w.b.x + 0.04, y: w.b.y } });
  const second: RoomScan = {
    ...base, id: 'two', openings: [{ id: 'e', kind: 'door', a: { x: 1, y: 9 }, b: { x: 1.8, y: 9 }, bottom: 0, top: 2 }],
    walls: [wall('n1', 0.8, 5, 0.8, 9), wall('n2', 2, 5, 2, 9), wall('n3', 0.8, 9, 2, 9), wall('r1', 0, 9.1, 4, 9.1), wall('r2', 4, 9.1, 4, 13), wall('r3', 4, 13, 0, 13), wall('r4', 0, 13, 0, 9.1)].map(off),
  };
  const after = addWalk(before, second, paced([[1.4, 5.5], [1.4, 8], [1.4, 10], [3, 12], [1, 12]]), () => undefined);
  assert.equal(after.rooms.length, 3);
  assert.deepEqual(after.rooms[0], before.rooms[0], 'the finished room is not touched');
  const whole = after.rooms[1];
  assert.equal(whole.id, hall.id);
  assert.equal(whole.others[0], hall.scan, 'the first scan is kept');
  assert.equal(isOpen(whole.scan), false);
  assert.ok(Math.abs(Math.abs(signedArea(whole.scan.floor)) - 1.2 * 5) < 0.5, `${signedArea(whole.scan.floor)}`);

  // Walking through the finished rooms again adds nothing.
  const again = addWalk(after, { ...second, id: 'three' }, paced([[1.4, 5.5], [1.4, 8], [1.4, 10], [3, 12], [1, 12]]), () => undefined);
  assert.equal(again.rooms.length, 3);
});

test('a scan stops only for stairs, or when it is too long or large', () => {
  const go = (step: (i: number) => { x: number; y: number; up: number }) => {
    let walk = newWalk();
    for (let i = 0; i < 1200; i++) {
      const next = follow(walk, step(i));
      if (next.stop) return [next.stop, i];
      walk = next.walk;
    }
    return [];
  };
  assert.equal(go((i) => ({ x: i * 0.05, y: 0, up: 1.4 + i * 0.05 }))[0], 'floor');
  assert.deepEqual(go((i) => ({ x: Math.sin(i / 9), y: 0, up: 1.4 })), ['long', Math.floor(330 / 0.35)]);
  assert.equal(go((i) => ({ x: i * 0.2, y: 0, up: 1.4 }))[0], 'long');
});

test('a room is named by what was seen most, from inside it', () => {
  const looks = ['kitchen', 'kitchen', 'bedroom', 'kitchen'].map((kind) => ({ x: 1, y: 1, kind }));
  assert.equal(looksIn(looks, corners([0, 0, 2, 2])), 'kitchen');
  assert.equal(looksIn(looks, corners([5, 5, 7, 7])), undefined, 'seen from elsewhere');
  assert.equal(looksIn(looks.slice(0, 2), corners([0, 0, 2, 2])), undefined, 'too few');
});
