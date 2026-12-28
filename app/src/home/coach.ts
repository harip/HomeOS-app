import { add, direction, dist, inside, mid, sub, type Point } from './geometry.ts';
import type { RoomScan, SavedRoom } from './types.ts';
import type { At } from './walk.ts';

/** The next place to point the phone. In degrees, positive is right and up. See Guide.swift. */
export type Aim = { kind: 'turn' | 'tilt' | 'walk' | 'wall' | 'stuck' | 'door'; turn: number; tilt: number; missing?: boolean };

/** What the phone reports while scanning, about three times a second. */
export type Live = {
  /** Where the phone is, when it knows. */
  at?: At;
  /** Which way it points on the floor plan, in degrees. */
  facing?: number;
  /** The phone lost its place, because the app was in the background. */
  lost?: boolean;
  /** 0 to 1. */
  share: number;
  covered: boolean;
  /** What kind of room the camera sees, when it has a new answer and is sure. */
  look?: string;
  aim?: Aim;
  problem?: 'slow' | 'dark' | 'closer' | 'back' | 'plain' | 'starting';
};

const problems: Record<NonNullable<Live['problem']>, string> = {
  slow: 'Move slower',
  dark: 'It’s dark. Turn on a light, or tap the flashlight',
  closer: 'Move closer to the wall',
  back: 'Step back from the wall',
  plain: 'Point at something with more detail',
  starting: 'Move the phone slowly to begin',
};

const way = (turn: number) => (Math.abs(turn) > 120 ? 'Turn around' : turn > 0 ? 'Turn right' : 'Turn left');

function words({ kind, turn, tilt, missing }: Aim): string {
  if (kind === 'door') return Math.abs(turn) > 25 ? `${way(turn)} to the next door` : 'Go through the door, or tap I’m done';
  if (kind === 'wall') return 'Walk closer to a wall';
  const wall = missing ? '. One wall is missing.' : '';
  if (kind === 'turn') return way(turn) + (wall || ' slowly');
  if (kind === 'tilt') return tilt > 0 ? 'Point up' : 'Point down';
  return missing ? 'Walk to the missing wall' : 'Walk to the blue stripes';
}

/** One instruction at a time, the most urgent first. */
export function coach(live: Live | null, covered = 'Room covered. Tap Finish.', stuck = 'That’s all I can see. Tap Finish.'): string {
  if (!live) return 'Point at a wall to begin';
  if (live.problem) return problems[live.problem];
  if (live.aim?.kind === 'door') return words(live.aim);
  if (live.covered) return covered;
  if (live.aim?.kind === 'stuck') return stuck;
  return live.aim ? words(live.aim) : 'Point at a wall to begin';
}

const wrap = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** Points to the nearest door of this room that doesn't lead to a finished room, or to where the person has been. */
export function nextDoor(scan: RoomScan, rooms: SavedRoom[], at: Point, facing: number, walked: Point[] = []): Aim | undefined {
  const base = (s: RoomScan) => Math.min(...s.walls.map((w) => w.base));
  const done = rooms.filter((r) => r.scan.id !== scan.id && r.scan.walls.length > 0 && Math.abs(base(r.scan) - base(scan)) < 1);
  let best: { way: number; far: number } | undefined;
  for (const o of scan.openings) {
    if (o.kind === 'window') continue;
    const middle = mid(o.a, o.b);
    const along = direction(o);
    const across = { x: -along.y * 0.6, y: along.x * 0.6 };
    const beyond = [add(middle, across), sub(middle, across)].find((p) => !inside(p, scan.floor));
    if (!beyond || done.some((r) => inside(beyond, r.scan.floor)) || walked.some((p) => dist(p, beyond) < 0.8)) continue;
    // Aim just past the door, so the arrow stays steady while going through it.
    const to = sub(beyond, at);
    const far = dist(middle, at);
    if (!best || far < best.far) best = { far, way: (Math.atan2(to.y, to.x) * 180) / Math.PI };
  }
  return best && { kind: 'door', turn: wrap(best.way - facing), tilt: 0 };
}
