import { Alert, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';

import { roomSize, homeShared } from '../home/build.ts';
import { changeRoom, freeName, roomTypes, suggestedType } from '../home/rooms.ts';
import type { Home, Space } from '../home/types.ts';
import { showArea, showLength, type Units } from '../home/units.ts';
import { changeSpace } from '../store';
import { CameraSheet, LinkButton, Model, PrimaryButton, SecondaryButton, Symbol, Text } from '../ui/parts';
import { primary, radius, space as gap, useTheme } from '../ui/theme.ts';
import { openings, plural, tidied } from './words';

type Props = {
  space: Space; home: Home; roomId: string; warning?: string; units: Units;
  onReview: () => void; onNext: () => void; onFinish: () => void;
};

export function RoomSavedSheet({ space, home, roomId, warning, units, onReview, onNext, onFinish }: Props) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const room = home.rooms.find((r) => r.id === roomId)!;
  const saved = space.rooms.find((r) => r.id === roomId)!;
  const [long, short] = roomSize(room);
  const mine = new Set(room.walls.map((w) => w.id));
  const touching = new Set(homeShared(home).filter((s) => mine.has(s.wall)).map((s) => s.other));
  const neighbors = home.rooms.filter((r) => r.walls.some((w) => touching.has(w.id))).map((r) => r.name);
  const suggested = suggestedType(saved.scan.label);
  const base = room.name.replace(/ \d+$/, '');
  const known = roomTypes.includes(base);

  const rename = (name: string) =>
    changeSpace(space.id, (s) => changeRoom(s, roomId, (r) => ({ ...r, name: freeName(name, s.rooms.filter((o) => o.id !== roomId).map((o) => o.name)) })));
  const other = () =>
    Alert.prompt('Room name', undefined, (text) => { if (text?.trim()) rename(text.trim()); }, 'plain-text', known ? '' : room.name);
  const summary = [`${showLength(long, units)} × ${showLength(short, units)}`, showArea(room.area, units), openings(room)].filter(Boolean).join(' · ');
  const tidy = tidied(room.tidied);

  return (
    <CameraSheet>
      <ScrollView style={{ maxHeight: height * 0.7 }} alwaysBounceVertical={false} contentContainerStyle={{ gap: gap.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: gap.sm }}>
          <Symbol name="checkmark.circle.fill" size={26} color={theme.success} />
          <Text look="headline" accessibilityRole="header" style={{ flex: 1 }}>{`${room.name} added`}</Text>
        </View>
        <Text look="small">{summary}</Text>
        {warning && <Text look="small" tone="warning">{warning}</Text>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: gap.md }}>
          <Model still plain home={home} label="3D model of the rooms so far" style={{ width: 110, height: 90 }} />
          <View style={{ flex: 1 }}>
            {neighbors.length > 0 && <Text look="title">{`Joined to ${neighbors.join(' and ')}`}</Text>}
            {space.rooms.length > 1 && <Text look="small">{`${space.name} now has ${plural(space.rooms.length, 'room')}.`}</Text>}
            {tidy && <Text look="small" tone="success">{tidy}</Text>}
            <LinkButton label="Review walls" onPress={onReview} />
          </View>
        </View>
        <View style={{ gap: gap.sm }}>
          <Text look="title">Room type</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: gap.sm }}>
            {[...roomTypes, 'Other'].map((name) => {
              const on = name === 'Other' ? !known : name === base;
              return (
                <Pressable
                  key={name} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => (name === 'Other' ? other() : rename(name))}
                  style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderRadius: radius.full, opacity: pressed ? 0.7 : 1, backgroundColor: on ? primary.fill : theme.fill })}
                >
                  <Text look="small" style={{ color: on ? primary.text : theme.text, fontWeight: on ? '600' : '400' }}>{name}</Text>
                </Pressable>
              );
            })}
          </View>
          {suggested && suggested === base && <Text look="label">Suggested from the scan</Text>}
        </View>
      </ScrollView>
      <View style={{ gap: gap.sm, marginTop: gap.lg }}>
        {space.kind === 'room' ? (
          <>
            <PrimaryButton label="Finish" onPress={onFinish} />
            <SecondaryButton plain label="Scan another room" onPress={onNext} />
          </>
        ) : (
          <>
            <PrimaryButton label="Scan next room" onPress={onNext} />
            <SecondaryButton plain label={space.kind === 'home' ? 'Finish home' : 'Finish'} onPress={onFinish} />
          </>
        )}
      </View>
    </CameraSheet>
  );
}
