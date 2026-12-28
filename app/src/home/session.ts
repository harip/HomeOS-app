import type { Live } from './coach.ts';
import { findDouble, overlapToSettle } from './overlap.ts';
import { addWalk } from './resume.ts';
import { labelFromThings, suggestedType } from './rooms.ts';
import { looksIn } from './sight.ts';
import { splitRooms } from './split.ts';
import type { RoomScan, Space } from './types.ts';
import { follow, newWalk, type Walk } from './walk.ts';

export type LiveScan = Live & { scan?: RoomScan };
type Part = { walk: Walk; seen: number };

/** What the app works out during a whole house walk. The scan screen and the replay of recordings both use it. */
export class WalkSession {
  scan = '';
  private now: Part = { walk: newWalk(), seen: 0 };
  /** Scans that have ended. Their finished rooms arrive a little later. */
  private ended = new Map<string, Part>();

  get path() { return this.now.walk.path; }

  begin(scan: string) {
    if (this.scan) this.ended.set(this.scan, this.now);
    this.scan = scan;
    this.now = { walk: newWalk(), seen: 0 };
  }

  /** Takes in one live update. The answer says why RoomPlan needs a fresh scan, if it does. */
  update(next: LiveScan) {
    // The last update of the scan before this one can still arrive.
    if (next.scan && next.scan.id !== this.scan) return undefined;
    this.now.seen = Math.max(this.now.seen, next.covered ? 1 : next.share);
    if (!next.at) return undefined;
    const { walk, stop } = follow(this.now.walk, next.at, next);
    this.now.walk = walk;
    return stop;
  }

  /** New rooms in the running scan, worked out every few seconds. Closets don't count. */
  count(space: Space | undefined, scan: RoomScan | undefined) {
    if (!scan || scan.id !== this.scan || this.now.walk.updates % 9 !== 0) return undefined;
    return splitRooms(scan, this.path).filter((r) => r.label !== 'closet' && !findDouble(r, space?.rooms ?? [], overlapToSettle)).length;
  }

  /** Adds the rooms of a finished scan. */
  add(space: Space, scan: RoomScan): Space {
    const { walk, seen } = scan.id === this.scan ? this.now : this.ended.get(scan.id) ?? this.now;
    return addWalk(space, { ...scan, seen }, walk.path, (part) => (suggestedType(part.label) ? part.label : labelFromThings(part) ?? looksIn(walk.looks, part.floor)));
  }
}
