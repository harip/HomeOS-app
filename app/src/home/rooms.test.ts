import assert from 'node:assert/strict';
import { test } from 'node:test';

import { blueprint, planImage } from './blueprint.ts';
import { buildHome } from './build.ts';
import { coach } from './coach.ts';
import { addRoom, deleteRoom, firstName, mergeDouble, newRoom, takeJoined, switchScan } from './rooms.ts';
import { sampleSpace } from './sample.ts';

const kitchen = sampleSpace.rooms[0];
const again = { ...kitchen.scan, id: 'again' };
const twice = addRoom(sampleSpace, newRoom('Kitchen 2', again));

test('replacing a scan keeps the name, the pins and the old scan, and can be undone', () => {
  const replaced = mergeDouble(twice, 'again', kitchen.id, 'new');
  const room = replaced.rooms[0];
  assert.equal(replaced.rooms.length, sampleSpace.rooms.length);
  assert.deepEqual([room.name, room.scan.id, room.others[0].id, room.pins.length], ['Kitchen', 'again', 'kitchen', 1]);
  const back = switchScan(replaced, room.id, 'kitchen').rooms[0];
  assert.deepEqual([back.scan.id, back.others.map((s) => s.id)], ['kitchen', ['again']]);
});

test('keeping both leaves the first scan in use', () => {
  const room = mergeDouble(twice, 'again', kitchen.id, 'old').rooms[0];
  assert.deepEqual([room.scan.id, room.others[0].id], ['kitchen', 'again']);
});

test('new rooms get a free name', () => {
  assert.equal(firstName(sampleSpace, 'kitchen'), 'Kitchen 2');
  assert.equal(firstName(sampleSpace), 'Room 7');
});

test('a joined room that looks nothing like its scan is ignored', () => {
  const far = { ...kitchen.scan, walls: kitchen.scan.walls.map((w) => ({ ...w, id: `x${w.id}`, a: { x: w.a.x + 9, y: 0 }, b: { x: w.b.x + 9, y: 1 } })) };
  assert.equal(takeJoined(sampleSpace, { kitchen: far }).rooms[0].joined, undefined);
  const near = { ...kitchen.scan, walls: kitchen.scan.walls.map((w) => ({ ...w, id: `x${w.id}` })) };
  assert.deepEqual(takeJoined(sampleSpace, { kitchen: near }).rooms[0].joined?.walls.map((w) => w.id), kitchen.scan.walls.map((w) => w.id));
});

test('the blueprint is drawn to scale and stays on the page', () => {
  const home = buildHome(sampleSpace);
  for (const units of ['feet', 'meters'] as const) {
    const [page] = blueprint(home, { name: 'Home', source: 'As scanned', date: 'today' }, units);
    for (const s of page.shapes) {
      const xs = s.t === 'poly' ? s.p.filter((_, i) => i % 2 === 0) : [s.x];
      const ys = s.t === 'poly' ? s.p.filter((_, i) => i % 2 === 1) : [s.y];
      assert.ok(Math.min(...xs) >= 20 && Math.max(...xs) <= page.width - 20, `${units} x`);
      assert.ok(Math.min(...ys) >= 20 && Math.max(...ys) <= page.height - 20, `${units} y`);
    }
  }
  const [page] = blueprint(home, { name: 'Home', source: 'As scanned', date: 'today' }, 'feet');
  const widest = page.shapes.find((s) => s.t === 'text' && s.text === '29′ 6″');
  assert.ok(widest, 'overall width is written');
  assert.ok(planImage(home, 'feet').height > 300);
});

test('guidance gives the most urgent instruction', () => {
  assert.equal(coach({ share: 0.5, covered: false, aim: { kind: 'turn', turn: 60, tilt: 0 }, problem: 'slow' }), 'Move slower');
  assert.equal(coach({ share: 0.5, covered: false, aim: { kind: 'turn', turn: 60, tilt: 0 } }), 'Turn right slowly');
  assert.equal(coach({ share: 1, covered: true }), 'Room covered. Tap Finish.');
});

test('deleting a room takes it out of the designs too', () => {
  const [kitchen, living] = sampleSpace.rooms;
  const space = {
    ...sampleSpace,
    designs: [{
      id: 'd', name: 'My design', base: buildHome(sampleSpace),
      changes: [
        { kind: 'thing' as const, room: kitchen.id, label: 'a', thing: kitchen.scan.things[0] },
        { kind: 'thing' as const, room: living.id, label: 'b', thing: living.scan.things[0] },
      ],
    }],
  };
  const after = deleteRoom(space, kitchen.id);
  assert.equal(after.rooms.length, space.rooms.length - 1);
  assert.ok(!after.designs[0].base.rooms.some((r) => r.id === kitchen.id));
  assert.deepEqual(after.designs[0].changes.map((c) => c.label), ['b']);
  assert.equal(space.rooms.length, sampleSpace.rooms.length);
});
