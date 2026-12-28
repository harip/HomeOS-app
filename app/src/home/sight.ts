import { inside, type Point } from './geometry.ts';

/*
 * What the phone's image recognizer thinks the camera sees, about once a second. See Sight.swift.
 * It only helps to name rooms. On a real phone it called a bedroom a closet for half a minute,
 * so it must never decide where a room begins or ends.
 */

export type Look = Point & { kind: string };

/** The kind that more than half of the looks from inside this floor agree on. */
export function looksIn(looks: Look[], floor: Point[]): string | undefined {
  const here = looks.filter((l) => inside(l, floor));
  const count = (kind: string) => here.filter((l) => l.kind === kind).length;
  return here.map((l) => l.kind).find((kind) => count(kind) > 2 && count(kind) > here.length / 2);
}
