import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { buildHome } from './build.ts';
import { centroid } from './geometry.ts';
import { Recorder, recordingsIn, replay, version } from './recording.ts';
import { sampleSpace } from './sample.ts';
import { WalkSession, type LiveScan } from './session.ts';
import type { RoomScan, Space } from './types.ts';

const rooms = sampleSpace.rooms.map((r) => r.scan);
const whole: RoomScan = { ...rooms[0], id: 'one', label: undefined, walls: rooms.flatMap((r) => r.walls), openings: rooms.flatMap((r) => r.openings), things: rooms.flatMap((r) => r.things) };
const empty: Space = { ...sampleSpace, rooms: [], designs: [] };

function record() {
  let text = '';
  const recorder = new Recorder((more) => { text += more; });
  const session = new WalkSession();
  recorder.add({ kind: 'start', version, build: 'test', space: empty });
  session.begin('one');
  recorder.add({ kind: 'begin', scan: 'one' });
  const stops = rooms.map((r) => centroid(r.floor));
  for (let i = 1; i < stops.length; i++) {
    for (let k = 0; k <= 20; k++) {
      const at = { x: stops[i - 1].x + ((stops[i].x - stops[i - 1].x) * k) / 20, y: stops[i - 1].y + ((stops[i].y - stops[i - 1].y) * k) / 20, up: 1.4 };
      const live: LiveScan = { share: 0.9, covered: false, at, look: 'kitchen', scan: { ...whole, date: `${i}-${k}` } };
      recorder.live(live);
      session.update(live);
    }
  }
  recorder.add({ kind: 'done' });
  recorder.add({ kind: 'event', event: { type: 'saved', scan: whole } });
  return { text, space: session.add(empty, whole) };
}

test('a replay gives the same rooms as the walk', () => {
  const { text, space } = record();
  const again = replay(text);
  assert.equal(again.space.rooms.length, 6);
  assert.deepEqual(again.space.rooms.map((r) => [r.name, r.scan.walls.length]), space.rooms.map((r) => [r.name, r.scan.walls.length]));
  assert.equal(text.split('"walls"').length - 1, 2, 'an unchanged scan is written once, and once when saved');
});

test('a single room is not cut up when it is replayed', () => {
  let text = '';
  const recorder = new Recorder((more) => { text += more; });
  recorder.add({ kind: 'start', version, build: 'test', space: empty, mode: 'room' });
  for (const room of rooms.slice(0, 2)) {
    recorder.add({ kind: 'begin', scan: room.id });
    recorder.live({ share: 1, covered: true, scan: room });
    recorder.add({ kind: 'event', event: { type: 'saved', scan: room } });
  }
  const { space } = replay(text);
  assert.deepEqual(space.rooms.map((r) => r.scan.walls.length), rooms.slice(0, 2).map((r) => r.walls.length));
  assert.deepEqual(space.rooms.map((r) => r.scan.id), rooms.slice(0, 2).map((r) => r.id));
});

test('a shared report holds the recordings, and a cut off line does no harm', () => {
  const { text } = record();
  const report = `2026-12-28T01:00:00Z [normal] Tracking normal\n=== RECORDING home--a ===\n${text}{"t":1,"kind"\n=== RECORDING home--b ===\n${text}`;
  const found = recordingsIn(report);
  assert.deepEqual(found.map((f) => f.name), ['home--a', 'home--b']);
  assert.equal(replay(found[0].text).space.rooms.length, 6);
});

test('the older Shape lines can be replayed', () => {
  const p = (...points: { x: number; y: number }[]) => points.flatMap((q) => [Math.round(q.x * 100), Math.round(q.y * 100)]);
  const shape = {
    walls: whole.walls.map((w) => p(w.a, w.b)), openings: whole.openings.map((o) => [o.kind, ...p(o.a, o.b)]), floor: p(...whole.floor),
    things: whole.things.map((t) => [t.kind, ...p(t.center)]), path: p(...replay(record().text).path),
  };
  const [one] = recordingsIn(`2026-12-28T01:00:00Z [normal] Shape ${JSON.stringify(shape)}\n`);
  assert.equal(replay(one.text).space.rooms.length, 6);
});

// Recorded walks show the inside of real homes, so they are kept on one computer and never in Git.
const folder = new URL('../../recordings/', import.meta.url);
for (const name of existsSync(folder) ? readdirSync(folder).filter((n) => n.endsWith('.expected.json')) : []) {
  test(`real walk: ${name}`, () => {
    const expected: { rooms: { name: string; sqft: number }[] } = JSON.parse(readFileSync(new URL(name, folder), 'utf8'));
    const { space } = replay(readFileSync(new URL(name.replace('.expected.json', '.jsonl'), folder), 'utf8'));
    const found = buildHome(space).rooms.map((r) => ({ name: r.name, sqft: r.area * 10.764 }));
    assert.deepEqual(found.map((r) => r.name).sort(), expected.rooms.map((r) => r.name).sort());
    for (const { name: room, sqft } of expected.rooms) assert.ok(Math.abs(found.find((r) => r.name === room)!.sqft / sqft - 1) < 0.05, `${room} has the wrong size`);
  });
}
