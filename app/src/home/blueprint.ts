import { homeArea, homeStories } from './build.ts';
import { bounds } from './geometry.ts';
import { drawPlan, lightPlan, type Shape } from './plan.ts';
import type { Home } from './types.ts';
import { showArea, showLength, type Units } from './units.ts';

export type Page = { width: number; height: number; shapes: Shape[] };
export type Title = { name: string; source: string; date: string };

const pointsPerMeter = 72 / 0.0254;
const ink = lightPlan;

const papers = { feet: [612, 792], meters: [595, 842] } as const;
const scales = {
  feet: [[24, '1/2″ = 1′'], [48, '1/4″ = 1′'], [64, '3/16″ = 1′'], [96, '1/8″ = 1′'], [128, '3/32″ = 1′'], [192, '1/16″ = 1′'], [384, '1/32″ = 1′']],
  meters: [[20, '1:20'], [50, '1:50'], [75, '1:75'], [100, '1:100'], [150, '1:150'], [200, '1:200'], [500, '1:500']],
} as const;

export const floorName = (story: number, all: number[]) => (all.length > 1 ? `Floor ${all.indexOf(story) + 1}` : 'Floor plan');

/** One page for each floor, at a true scale when printed at 100%. Black on white. */
export function blueprint(home: Home, title: Title, units: Units): Page[] {
  const stories = homeStories(home);
  return stories.map((story) => {
    const floor: Home = { rooms: home.rooms.filter((r) => r.story === story) };
    const box = bounds(floor.rooms.flatMap((r) => [...r.floor, ...r.walls.flatMap((w) => [w.a, w.b])]));
    const [w, h] = [box.maxX - box.minX + 0.3, box.maxY - box.minY + 0.3];
    const [short, long] = papers[units];
    const [width, height] = w > h ? [long, short] : [short, long];
    const margin = 36;
    const footer = 64;
    const room = { width: width - 2 * margin, height: height - 2 * margin - footer };
    const space = 36;
    const fits = ([scale]: readonly [number, string]) =>
      (w * pointsPerMeter) / scale <= room.width - 2 * space && (h * pointsPerMeter) / scale <= room.height - 2 * space;
    const list = scales[units];
    const [ratio, words] = list.find(fits) ?? list[list.length - 1];

    const plan = drawPlan(floor, { ...room, units, colors: ink, names: true, sizes: 'walls', scale: pointsPerMeter / ratio });
    const outer = drawPlan(floor, { ...room, units, colors: ink, sizes: 'outer', scale: pointsPerMeter / ratio });
    // The overall sizes are the last shapes of the second drawing.
    const extra = outer.shapes.slice(outer.shapes.length - outerCount);
    const shapes = move([...plan.shapes, ...extra], margin, margin);

    const base = height - margin - footer + 12;
    const line = (p: number[], w = 0.8): Shape => ({ t: 'poly', p, stroke: ink.wall, w, open: true });
    const words2 = (x: number, y: number, text: string, size: number, bold = false, color = ink.text): Shape =>
      ({ t: 'text', x, y, text, size, bold, color, align: 'left' });
    shapes.push(
      line([margin, base, width - margin, base]),
      words2(margin, base + 16, title.name, 14, true),
      words2(margin, base + 32, `${title.source} · ${floorName(story, stories)} · ${showArea(homeArea(floor), units)}`, 9),
      words2(margin, base + 45, `Scanned with HomeOS on ${title.date}. Check key sizes by hand before building.`, 7.5, false, ink.muted),
    );
    // A bar to check the print against.
    const bar = units === 'feet' ? 10 * 0.3048 : 3;
    const size = (bar * pointsPerMeter) / ratio;
    const left = width - margin - size;
    shapes.push(
      line([left, base + 18, left + size, base + 18], 1.5),
      line([left, base + 14, left, base + 22]), line([left + size, base + 14, left + size, base + 22]),
      { t: 'text', x: left + size / 2, y: base + 30, text: `${units === 'feet' ? showLength(bar, units).replace(' 0″', '') : '3 m'} at ${words}`, size: 8, color: ink.text },
    );
    if (floor.rooms.some((r) => r.walls.some((x) => x.measured !== undefined))) {
      shapes.push({ t: 'text', x: left + size / 2, y: base + 43, text: '• measured by hand', size: 7.5, color: ink.muted });
    }
    return { width, height, shapes };
  });
}

/** Two lines, four ticks and two sizes. */
const outerCount = 8;

export function move(shapes: Shape[], dx: number, dy: number): Shape[] {
  return shapes.map((s) =>
    s.t === 'poly' ? { ...s, p: s.p.map((v, i) => v + (i % 2 ? dy : dx)) } : { ...s, x: s.x + dx, y: s.y + dy });
}

/** All floors in one picture, one below the other. */
export function planImage(home: Home, units: Units): Page {
  const width = 900;
  let top = 0;
  const shapes: Shape[] = [];
  for (const story of homeStories(home)) {
    const floor: Home = { rooms: home.rooms.filter((r) => r.story === story) };
    const box = bounds(floor.rooms.flatMap((r) => r.walls.flatMap((w) => [w.a, w.b])));
    const height = Math.round(Math.min(1200, ((width - 80) * (box.maxY - box.minY)) / Math.max(box.maxX - box.minX, 1) + 100));
    shapes.push(...move(drawPlan(floor, { width, height, units, colors: ink, names: true, sizes: 'outer' }).shapes, 0, top));
    top += height;
  }
  return { width, height: Math.max(top, 1), shapes };
}
