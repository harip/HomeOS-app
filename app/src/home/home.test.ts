import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildHome, fixFits, homeArea, keepNames, roomSize } from './build.ts';
import { addOpening, applyDesign, furniture, placeThing, removedWalls, removeWall, wallById } from './design.ts';
import { add, angleBetween, dist, dot, length, nearest, rotate, signedArea, sub, triangles } from './geometry.ts';
import { notMeasuring, tapMeasure } from './measure.ts';
import { findDouble, overlap } from './overlap.ts';
import { drawPlan, lightPlan, wallAt } from './plan.ts';
import { sampleScan, sampleSpace } from './sample.ts';
import { faces, facing, homeSolids, printSize, printSolids, stl, thingCorners } from './solids.ts';
import type { RoomScan, SavedRoom, Space } from './types.ts';
import { readLength, showArea, showLength } from './units.ts';

const near = (a: number, b: number, slack = 1e-6) => assert.ok(Math.abs(a - b) <= slack, `${a} is not ${b}`);
const room = (scan: RoomScan, more: Partial<SavedRoom> = {}): SavedRoom => ({
  id: scan.id, name: scan.id, scan, others: [], tidy: true, fixes: {}, pins: [], ...more,
});
const space = (...rooms: SavedRoom[]): Space => ({ ...sampleSpace, rooms });
const box = (id = 'r') => sampleScan(id, '', [0, 0, 4, 3], [['door', 'top', 0.5, 1.3]], []);
const corner = (r: ReturnType<typeof buildHome>['rooms'][0], i: number) =>
  (angleBetween(r.walls[i], r.walls[(i + 1) % 4]) * 180) / Math.PI;

test('the sample home keeps its rooms, sizes and shared walls', () => {
  const home = buildHome(sampleSpace);
  assert.equal(home.rooms.length, 6);
  assert.ok(home.rooms.every((r) => r.closed && r.walls.length === 4));
  near(roomSize(home.rooms[0])[0], 3.69, 0.001);
  assert.ok(home.rooms.every((r) => r.tidied.squared === 0), 'square rooms need no squaring');
  assert.ok(home.rooms.every((r) => r.tidied.joined > 0), 'every room shares a wall');
  assert.ok(homeArea(home) > 60 && homeArea(home) < 68);
});

test('crooked corners become square, and turning tidy off brings the scan back', () => {
  const scan = box();
  const crooked = { ...scan, walls: scan.walls.map((w, i) => (i === 1 ? { ...w, b: { x: w.b.x + 0.12, y: w.b.y } } : i === 2 ? { ...w, a: { x: w.a.x + 0.12, y: w.a.y } } : w)) };
  const before = JSON.stringify(crooked);
  const tidied = buildHome(space(room(crooked))).rooms[0];
  assert.ok(tidied.tidied.squared > 0);
  for (let i = 0; i < 4; i++) near(corner(tidied, i), 90, 1e-4);
  const raw = buildHome(space(room(crooked, { tidy: false }))).rooms[0];
  assert.deepEqual(raw.tidied, { joined: 0, squared: 0 });
  crooked.walls.forEach((w) => assert.ok(raw.walls.some((r) => r.id === w.id && Math.abs(length(r) - length(w)) < 1e-9)));
  assert.equal(JSON.stringify(crooked), before, 'the scan is unchanged');
});

test('a really angled wall is left alone', () => {
  const p = [[0, 0], [4, 0], [4, 2], [3, 3], [0, 3]].map(([x, y]) => ({ x, y }));
  const walls = p.map((a, i) => ({ id: `w${i}`, a, b: p[(i + 1) % 5], base: 0, height: 2.5 }));
  const built = buildHome(space(room({ ...box(), walls, floor: p, openings: [] }))).rooms[0];
  assert.equal(built.tidied.squared, 0);
  near(built.area, 11.5, 1e-6);
});

test('a wall captured twice in one room becomes one', () => {
  const scan = box();
  const w = scan.walls[0];
  const twice = { ...w, id: 'twice', a: { x: w.a.x + 0.02, y: w.a.y - 0.05 }, b: { x: w.b.x + 0.02, y: w.b.y - 0.05 } };
  const built = buildHome(space(room({ ...scan, walls: [...scan.walls, twice] }))).rooms[0];
  assert.equal(built.walls.length, 4);
  assert.equal(built.tidied.joined, 1);
});

test('rooms that run into each other by a few inches meet in the middle', () => {
  const left = sampleScan('left', '', [0, 0, 4, 3], [], []);
  const right = sampleScan('right', '', [3.9, 0, 7, 3], [], []);
  const [a, b] = buildHome(space(room(left), room(right))).rooms;
  near(roomSize(a)[0], 3.95, 1e-3);
  near(roomSize(b)[0], 3.05, 1e-3);
});

test('neighbors keep their inside sizes when walls are joined', () => {
  const left = sampleScan('left', '', [0, 0, 4, 3], [], []);
  const right = sampleScan('right', '', [4.12, 0, 7, 3], [], []);
  const [a, b] = buildHome(space(room(left), room(right))).rooms;
  near(roomSize(a)[0], 4, 1e-6);
  near(roomSize(b)[1], 2.88, 1e-6);
  assert.equal(a.tidied.joined, 1);
});

test('a typed length is exact, the opposite wall follows and corners stay square', () => {
  const fixed = buildHome(space(room(box(), { fixes: { 'r-top': { length: 4.1, square: true } } }))).rooms[0];
  const wall = (id: string) => fixed.walls.find((w) => w.id === id)!;
  near(length(wall('r-top')), 4.1);
  near(length(wall('r-bottom')), 4.1);
  near(length(wall('r-left')), 3);
  assert.equal(wall('r-top').measured, 4.1);
  near(wall('r-top').scanned, 4);
  assert.equal(wall('r-bottom').measured, undefined);
  for (let i = 0; i < 4; i++) near(corner(fixed, i), 90, 1e-4);
  const door = fixed.openings[0];
  near(dist(door.a, door.b), 0.8);
  near(Math.min(...[door.a, door.b].map((p) => dist(p, wall('r-top').a))), 0.5, 1e-6);
});

test('in an L-shaped room the difference is shared and the room still closes', () => {
  const p = [[0, 0], [5, 0], [5, 2], [3, 2], [3, 4], [0, 4]].map(([x, y]) => ({ x, y }));
  const walls = p.map((a, i) => ({ id: `w${i}`, a, b: p[(i + 1) % 6], base: 0, height: 2.5 }));
  const r = room({ ...box(), walls, floor: p, openings: [] }, { fixes: { w0: { length: 5.2, square: true } } });
  const built = buildHome(space(r)).rooms[0];
  const size = (id: string) => length(built.walls.find((w) => w.id === id)!);
  near(size('w0'), 5.2);
  near(size('w2') + size('w4'), 5.2);
  built.walls.forEach((w, i) => near(dist(w.b, built.walls[(i + 1) % 6].a), 0));
});

test('typed lengths that contradict each other are refused', () => {
  const s = space(room(box(), { fixes: { 'r-top': { length: 4.1, square: true } } }));
  assert.equal(fixFits(s, 'r', 'r-bottom', { length: 4.3, square: true }), false);
  assert.equal(fixFits(s, 'r', 'r-bottom', { length: 4.1, square: true }), true);
  assert.equal(fixFits(s, 'r', 'r-left', { length: 3.2, square: true }), true);
  assert.equal(fixFits(s, 'r', 'r-bottom', { length: 4.3, square: false }), true);
});

test('without square corners only the typed wall changes length to match', () => {
  const built = buildHome(space(room(box(), { fixes: { 'r-top': { length: 4.3, square: false } } }))).rooms[0];
  near(length(built.walls.find((w) => w.id === 'r-top')!), 4.3);
  near(length(built.walls.find((w) => w.id === 'r-bottom')!), 4);
});

test('a room scanned again is found, neighbors and other floors are not', () => {
  const rooms = sampleSpace.rooms;
  const again = sampleScan('new', '', [5.35, 0.05, 9, 3], [], []);
  assert.equal(findDouble(again, rooms)?.name, 'Kitchen');
  assert.equal(findDouble(sampleScan('new', '', [9.1, 0, 12, 3], [], []), rooms), null);
  const upstairs = { ...again, walls: again.walls.map((w) => ({ ...w, base: 2.9 })) };
  assert.equal(findDouble(upstairs, rooms), null);
  const half = sampleScan('half', '', [7, 0, 11, 3], [], []);
  assert.equal(findDouble(half, rooms)?.name, 'Kitchen');
  near(overlap(box().floor, box().floor), 1);
});

test('joined rooms get their first wall names back', () => {
  const scan = box();
  const renamed = {
    walls: scan.walls.map((w, i) => ({ ...w, id: `new${i}` })),
    openings: scan.openings.map((o) => ({ ...o, wall: 'new0' })),
  };
  const named = keepNames(renamed, scan);
  assert.deepEqual(named.walls.map((w) => w.id), scan.walls.map((w) => w.id));
  assert.equal(named.openings[0].wall, 'r-top');
});

test('triangles cover a room with an inside corner', () => {
  const p = [[0, 0], [5, 0], [5, 2], [3, 2], [3, 4], [0, 4]].map(([x, y]) => ({ x, y }));
  const t = triangles(p);
  let sum = 0;
  for (let i = 0; i < t.length; i += 3) sum += Math.abs(signedArea([p[t[i]], p[t[i + 1]], p[t[i + 2]]]));
  near(sum, 16);
});

test('every printed solid is closed and faces outward', () => {
  const solids = [...printSolids(buildHome(sampleSpace), { scale: 100, minWall: 2 }), ...homeSolids(buildHome(sampleSpace)), ...homeSolids(buildHome(sampleSpace), { real: true })];
  for (const s of solids) {
    const edges = new Map<string, number>();
    let volume = 0;
    for (const f of faces(s)) {
      const [p, q, r] = f;
      volume += (p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6;
      f.forEach((v, i) => {
        const key = `${v}|${f[(i + 1) % 3]}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      });
    }
    assert.ok(volume > 0, `${s.id} faces outward`);
    for (const [key, count] of edges) {
      assert.equal(count, 1);
      assert.equal(edges.get(key.split('|').reverse().join('|')), 1, `${s.id} is closed`);
    }
  }
});

test('the print is in millimeters at the chosen scale, with walls thick enough', () => {
  const home = buildHome(sampleSpace);
  const size = printSize(printSolids(home, { scale: 100, minWall: 2 }));
  near(size.width, 89.9 + 2 * 1.6 + 4, 1);
  near(size.height, 2 + 25.9, 0.01);
  assert.ok(stl(printSolids(home, { scale: 100, minWall: 2 })).startsWith('solid HomeOS\nfacet normal'));
});

test('the plan draws inside its box, and a tap finds the right wall', () => {
  const home = buildHome(sampleSpace);
  const plan = drawPlan(home, { width: 300, height: 260, units: 'feet', colors: lightPlan, names: true, sizes: 'outer' });
  for (const s of plan.shapes) {
    if (s.t === 'poly') s.p.forEach((v, i) => assert.ok(v >= 0 && v <= (i % 2 ? 260 : 300), `${v}`));
  }
  assert.ok(plan.shapes.some((s) => s.t === 'text' && s.text === 'Kitchen'));
  const wall = home.rooms[1].walls[0];
  const middle = { x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 };
  const back = plan.toHome(plan.toPage(middle));
  assert.equal(wallAt(home, back, 0.3)?.wall.id, wall.id);
});

test('one tap measures a wall, two measure between points', () => {
  const home = buildHome(sampleSpace);
  const wall = home.rooms[1].walls[0];
  const one = tapMeasure(home, notMeasuring, { x: (wall.a.x + wall.b.x) / 2, y: wall.a.y, z: 0 }, 0.3);
  near(one.meters!, length(wall));
  const two = tapMeasure(home, one, { x: wall.a.x, y: wall.a.y, z: 0 }, 0.1);
  near(two.meters!, length(wall) / 2, 1e-6);
  assert.equal(tapMeasure(home, two, { x: 100, y: 100, z: 0 }, 0.1).meters, null);
});

test('a design changes a copy and never the home', () => {
  const home = buildHome(sampleSpace);
  const before = JSON.stringify(home);
  const living = home.rooms.find((r) => r.id === 'living')!;
  const wall = living.walls.find((w) => w.id === 'living-right')!;
  const change = removeWall(home, living, wall);
  assert.ok(change.kind === 'remove' && change.ids.includes('kitchen-left'));
  const kitchen = home.rooms[0];
  const door = addOpening(kitchen, kitchen.walls.find((w) => w.id === 'kitchen-right')!, kitchen.walls[1].a, 'door', 'd1')!;
  const design = { id: 'd', name: 'Open', base: home, changes: [change, door] };
  const after = applyDesign(design);
  assert.ok(!after.rooms.some((r) => r.walls.some((w) => w.id === 'living-right' || w.id === 'kitchen-left')));
  assert.ok(after.rooms[0].openings.some((o) => o.id === 'd1'));
  assert.ok(removedWalls(design).length >= 2);
  homeSolids(after);
  assert.equal(JSON.stringify(home), before);
});

test('lengths are read and shown in both systems', () => {
  near(readLength('12′ 4″', 'feet')!, 148 * 0.0254);
  near(readLength(`12' 4.5"`, 'feet')!, 148.5 * 0.0254);
  near(readLength('12 4', 'feet')!, 148 * 0.0254);
  near(readLength('12ft 4in', 'feet')!, 148 * 0.0254);
  near(readLength('148"', 'feet')!, 148 * 0.0254);
  near(readLength('12.5', 'feet')!, 150 * 0.0254);
  near(readLength('376 cm', 'feet')!, 3.76);
  near(readLength('3,76', 'meters')!, 3.76);
  for (const bad of ['', '0', '-3', 'abc', '12 14', '5000']) assert.equal(readLength(bad, 'feet'), null);
  assert.equal(showLength(148 * 0.0254, 'feet'), '12′ 4″');
  assert.equal(showLength(143.9 * 0.0254, 'feet'), '12′ 0″');
  assert.equal(showLength(148.5 * 0.0254, 'feet', true), '12′ 4.5″');
  assert.equal(showLength(3.756, 'meters'), '3.76 m');
  assert.equal(showArea(10, 'feet'), '108 sq ft');
});

test('nothing breaks with an empty or unfinished room', () => {
  const none = buildHome(space());
  assert.deepEqual(drawPlan(none, { width: 100, height: 100, units: 'feet', colors: lightPlan }).shapes, []);
  const scan = box();
  const open = buildHome(space(room({ ...scan, walls: scan.walls.slice(0, 2) }))).rooms[0];
  assert.equal(open.closed, false);
  assert.ok(homeSolids({ rooms: [open] }).length > 0);
  assert.equal(rotate({ x: 1, y: 0 }, 0).x, 1);
});

test('furniture turns its back to the wall', () => {
  const room = buildHome(sampleSpace).rooms.find((r) => r.name === 'Living room')!;
  const sofa = room.things.find((t) => t.kind === 'sofa')!;
  const piece = facing(sofa, room);
  assert.ok(piece.width > piece.depth);
  const reach = (turn: number) => {
    const p = add(sofa.center, rotate({ x: 0, y: -piece.depth / 2 }, piece.angle + turn));
    return Math.min(...room.walls.map((w) => dist(nearest(p, w).point, p)));
  };
  assert.ok(reach(0) < reach(Math.PI));
  // However the scanner happened to turn the box, the drawing is the same.
  const again = facing({ ...sofa, angle: sofa.angle + Math.PI / 2, width: sofa.depth, depth: sofa.width }, room);
  assert.ok(Math.abs(Math.cos(again.angle - piece.angle) - 1) < 1e-9);
  near(again.width, piece.width);
});

test('a wall picked in 3D is found by its door too, and removing it leaves floor behind', () => {
  const home = buildHome(sampleSpace);
  const room = home.rooms[0];
  const door = room.openings.find((o) => o.kind === 'door')!;
  const hit = wallById(home, door.id)!;
  assert.equal(hit.wall.id, door.wall);
  const after = applyDesign({ id: 'd', name: 'd', base: home, changes: [removeWall(home, hit.room, hit.wall)] });
  const floors = (s: { kind: string }[]) => s.filter((x) => x.kind === 'floor').length;
  assert.ok(floors(homeSolids(after, { real: true, before: home })) > floors(homeSolids(after, { real: true })));
  assert.equal(wallById(home, 'nothing'), null);
});

test('new furniture stands inside the room, along its walls', () => {
  const room = buildHome(sampleSpace).rooms.find((r) => r.name === 'Living room')!;
  const corner = room.floor[0];
  const middle = { x: room.floor.reduce((s, p) => s + p.x, 0) / 4, y: room.floor.reduce((s, p) => s + p.y, 0) / 4 };
  const at = { x: corner.x + (middle.x - corner.x) * 0.1, y: corner.y + (middle.y - corner.y) * 0.1 };
  for (const piece of furniture) {
    const thing = placeThing(room, piece, at, 'new');
    for (const p of thingCorners(thing)) for (const w of room.walls) assert.ok(dot(sub(p, w.a), w.out) < 0, `${piece.name} is inside`);
  }
});
