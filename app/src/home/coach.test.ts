import assert from 'node:assert/strict';
import { test } from 'node:test';

import { coach, nextDoor, type Aim } from './coach.ts';
import { centroid } from './geometry.ts';
import { sampleScan, sampleSpace } from './sample.ts';

const aim = (kind: Aim['kind'], turn = 0, tilt = 0, missing = false) => ({ share: 0.5, covered: false, aim: { kind, turn, tilt, missing } });

test('says which way to go', () => {
  assert.equal(coach(aim('turn', 60)), 'Turn right slowly');
  assert.equal(coach(aim('turn', -60, 0, true)), 'Turn left. One wall is missing.');
  assert.equal(coach(aim('turn', 170)), 'Turn around slowly');
  assert.equal(coach(aim('tilt', 0, -30)), 'Point down');
  assert.equal(coach({ ...aim('turn', 60), problem: 'slow' }), 'Move slower');
  assert.equal(coach({ share: 1, covered: true }), 'Room covered. Tap Finish.');
  assert.match(coach(aim('stuck')), /Tap Finish/);
});

test('points to a door that has not been used', () => {
  const box: [number, number, number, number] = [0, 0, 4, 4];
  const room = sampleScan('a', 'bedroom', box, [['door', 'right', 1.6, 2.4], ['door', 'left', 1.6, 2.4], ['window', 'top', 1, 2]], []);
  const next = sampleScan('b', 'bathroom', [4.1, 0, 8, 4], [], []);
  const saved = (scan: typeof room) => ({ id: scan.id, name: scan.id, scan, others: [], tidy: true, fixes: {}, pins: [] });
  const at = centroid(room.floor);
  const tilt = (0.3 * 180) / Math.PI;
  // The room on the right is done, so only the door on the left is left. Facing right, that is behind.
  const door = nextDoor(room, [saved(room), saved(next)], at, tilt)!;
  assert.ok(Math.abs(Math.abs(door.turn) - 180) < 1);
  assert.equal(nextDoor(room, [saved(room), saved(next), saved(sampleScan('c', 'x', [-4, 0, -0.1, 4], [], []))], at, tilt), undefined);
  // From the middle of the room, facing up the plan, the right door is on the right.
  const right = nextDoor({ ...room, openings: room.openings.slice(0, 1) }, [], at, tilt - 90)!;
  assert.ok(Math.abs(right.turn - 90) < 1);
});

test('every sample room leads on until all are done', () => {
  const [kitchen, ...rest] = sampleSpace.rooms;
  assert.ok(nextDoor(kitchen.scan, [kitchen], centroid(kitchen.scan.floor), 0));
  assert.equal(nextDoor(kitchen.scan, [kitchen, ...rest], centroid(kitchen.scan.floor), 0), undefined);
});
