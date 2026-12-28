import type { Room, Space } from '../home/types.ts';

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const roomCount = (space: Space) => plural(space.rooms.length, 'room');

/** What goes when a space is deleted, for the question. */
export const allOf = (space: Space) => `${space.rooms.length === 1 ? 'Its room' : `Its ${space.rooms.length} rooms`}${space.designs.length ? ', plan and design' : ' and plan'}`;

export function day(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  const days = Math.round((new Date(today).setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

export const moment = (iso: string) => `${day(iso)}, ${new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;

export function openings(room: Room) {
  const count = (kind: string) => room.openings.filter((o) => o.kind === kind).length;
  return [
    [count('door'), 'door'], [count('window'), 'window'], [count('opening'), 'opening'],
  ].flatMap(([n, word]) => (n ? [plural(n as number, word as string)] : [])).join(' · ');
}

/** "Tidied 2 overlapping walls, squared 1 corner", or null when nothing changed. */
export function tidied({ joined, squared }: Room['tidied']) {
  const parts = [
    joined ? `tidied ${plural(joined, 'overlapping wall')}` : '',
    squared ? `squared ${plural(squared, 'corner')}` : '',
  ].filter(Boolean).join(', ');
  return parts ? parts[0].toUpperCase() + parts.slice(1) : null;
}
