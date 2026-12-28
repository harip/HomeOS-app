// Plays recorded walks back with the code as it is now. Run with: npm run replay -- <report or recording> [folder]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { buildHome } from '../src/home/build.ts';
import { bounds, centroid, dist, type Point } from '../src/home/geometry.ts';
import { recordingsIn, replay, type Replay } from '../src/home/recording.ts';

const [file, folder = 'recordings/out'] = process.argv.slice(2);
if (!file) throw new Error('Give the file of a scan report or a recording.');
const text = readFileSync(file, 'utf8');
const found = recordingsIn(text);
if (!found.length) found.push({ name: basename(file).replace(/\.\w+$/, ''), text });
mkdirSync(folder, { recursive: true });

for (const { name, text } of found) {
  const result = replay(text);
  const home = buildHome(result.space);
  console.log(`\n${name} (build ${result.build})`);
  for (const note of result.notes) console.log(`  ${note}`);
  const feet = (m: number) => { const inches = Math.round(m * 39.37 * 2) / 2; return `${Math.floor(inches / 12)}' ${inches % 12}"`; };
  for (const r of home.rooms) {
    console.log(`  ${r.name}: ${(r.area * 10.764).toFixed(0)} sq ft${r.closed ? '' : ', walls not closed'}`);
    // One room is compared with a tape, wall by wall.
    if (!text.includes('"mode":"room"')) continue;
    for (const w of r.walls) console.log(`    wall ${w.label}: ${feet(dist(w.a, w.b))}, scanned ${feet(w.scanned)}`);
    for (const o of r.openings) console.log(`    ${o.kind}: ${feet(dist(o.a, o.b))} wide`);
  }
  writeFileSync(join(folder, `${name}.jsonl`), text.trim() + '\n');
  writeFileSync(join(folder, `${name}.svg`), draw(result, home));
  console.log(`  Drawing: ${join(folder, `${name}.svg`)}`);
}

/** Left: what RoomPlan saw, with the path. Right: the rooms made from it. */
function draw({ scans, path }: Replay, home: ReturnType<typeof buildHome>) {
  const walls = scans.flatMap((s) => s.walls);
  const box = bounds([...walls.flatMap((w) => [w.a, w.b]), ...path, ...home.rooms.flatMap((r) => r.floor)]);
  const [wide, high] = [box.maxX - box.minX + 1, box.maxY - box.minY + 1];
  // Square, because Quick Look cuts off anything wider.
  const side = Math.max(wide * 2, high);
  const xy = (p: Point) => `${(p.x - box.minX + 0.5).toFixed(2)},${(p.y - box.minY + 0.5).toFixed(2)}`;
  const line = (points: Point[], color: string, width: number) => `<polyline points="${points.map(xy).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
  const colors = { door: '#d9480f', opening: '#e8a100', window: '#1c7ed6' };
  const seen = [
    ...walls.map((w) => line([w.a, w.b], '#222', 0.08)),
    ...scans.flatMap((s) => s.openings).map((o) => line([o.a, o.b], colors[o.kind], 0.12)),
    line(path, '#2b8a3e', 0.04),
  ];
  const made = home.rooms.flatMap((r, i) => {
    const [x, y] = xy(centroid(r.floor)).split(',');
    return [
      `<polygon points="${r.floor.map(xy).join(' ')}" fill="hsl(${i * 67} 70% 80%)" stroke="#222" stroke-width="0.04"/>`,
      `<text x="${x}" y="${y}" font-size="0.3" text-anchor="middle" font-family="sans-serif">${r.name.replace(/[<&]/g, '')}</text>`,
    ];
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" width="1400" height="1400"><rect width="100%" height="100%" fill="white"/>${seen.join('')}<g transform="translate(${wide} 0)">${made.join('')}</g></svg>\n`;
}
