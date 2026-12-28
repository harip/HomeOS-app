import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildHome } from './build.ts';
import { addRoom, newRoom, settleDouble } from './rooms.ts';
import { sampleSpace } from './sample.ts';
import { cutHeight, cutOff, homeSolids } from './solids.ts';
import { worthKeeping } from './walk.ts';

const [kitchen, living] = sampleSpace.rooms.map((r) => r.scan);
test('a glance is not a room', () => {
  assert.equal(worthKeeping(kitchen), true);
  assert.equal(worthKeeping({ ...kitchen, walls: kitchen.walls.slice(0, 2) }), false);
});

test('a room walked twice keeps the scan that saw more, without asking', () => {
  const twice = (before: number, after: number) => {
    const space = { ...sampleSpace, rooms: [newRoom('Kitchen', { ...kitchen, seen: before })] };
    return settleDouble(addRoom(space, newRoom('Kitchen 2', { ...kitchen, id: 'again', seen: after })), 'again').rooms;
  };
  assert.deepEqual(twice(0.4, 0.9).map((r) => [r.name, r.scan.id]), [['Kitchen', 'again']]);
  assert.deepEqual(twice(0.9, 0.4).map((r) => [r.name, r.scan.id]), [['Kitchen', kitchen.id]]);
  const next = settleDouble(addRoom({ ...sampleSpace, rooms: [newRoom('Kitchen', kitchen)] }, newRoom('Living room', living)), living.id);
  assert.equal(next.rooms.length, 2);
});

test('cut-off walls stand no higher than the cut, and doors stay open', () => {
  const home = buildHome(sampleSpace);
  const full = homeSolids(home);
  const cut = cutOff(home, full);
  assert.ok(Math.max(...full.map((s) => s.top)) > 2);
  assert.ok(Math.max(...cut.map((s) => s.top)) <= cutHeight + 1e-9);
  assert.equal(cut.filter((s) => s.kind === 'floor').length, home.rooms.length);
  assert.ok(cut.filter((s) => s.kind === 'wall').length < full.filter((s) => s.kind === 'wall').length, 'nothing above a door is left');
  const upstairs = { rooms: home.rooms.map((r) => ({ ...r, base: r.base + 3, walls: r.walls.map((w) => ({ ...w, base: w.base + 3 })) })) };
  const both = { rooms: [...home.rooms, ...upstairs.rooms] };
  assert.ok(Math.max(...cutOff(both, homeSolids(upstairs)).map((s) => s.top)) > 3.9);
});
