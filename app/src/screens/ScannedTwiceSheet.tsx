import { useMemo, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';

import { buildHome } from '../home/build.ts';
import type { Space } from '../home/types.ts';
import type { Units } from '../home/units.ts';
import { CameraSheet, LinkButton, Plan, PlanCard, PrimaryButton, Row, Text } from '../ui/parts';
import { radius, space as gap, useTheme } from '../ui/theme.ts';
import { day } from './words';

export type TwiceChoice = 'replace' | 'both' | 'different';
type Props = {
  space: Space; newId: string; oldId: string; units: Units;
  onChoose: (choice: TwiceChoice) => void; onKeepScanning: (choice: TwiceChoice) => void;
};

export function ScannedTwiceSheet({ space, newId, oldId, units, onChoose, onKeepScanning }: Props) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const [choice, setChoice] = useState<TwiceChoice>('replace');
  const old = space.rooms.find((r) => r.id === oldId);
  const added = space.rooms.find((r) => r.id === newId);
  // Both rooms are placed together so their outlines line up. Only the old one is drawn solid.
  const both = useMemo(() => buildHome({ rooms: [old, added].flatMap((r) => (r ? [{ ...r, tidy: false }] : [])) }), [old, added]);
  if (!old || !added) return null;
  const outline = both.rooms[1].walls.map((w) => ({ a: w.a, b: w.b }));
  const when = day(old.scan.date);

  const options: { key: TwiceChoice; title: string; detail: string; action: string }[] = [
    { key: 'replace', title: 'Replace the old scan', detail: `Keeps its name and notes. ${Object.keys(old.fixes).length ? 'Lengths you typed stay with the old scan. ' : ''}You can undo this.`, action: `Replace ${old.name}` },
    { key: 'both', title: 'Keep both as versions', detail: 'Compare them later and choose one.', action: 'Keep both' },
    { key: 'different', title: 'It’s a different room', detail: `Add it as a new room next to ${old.name}.`, action: 'Add as new room' },
  ];
  return (
    <CameraSheet>
      <ScrollView style={{ maxHeight: height * 0.68 }} alwaysBounceVertical={false} contentContainerStyle={{ gap: gap.md }}>
        <Text look="headline" accessibilityRole="header">{`You’ve scanned ${old.name} before`}</Text>
        <Text look="small">{`The new scan lines up with the one saved ${when === 'Today' ? 'earlier today' : when === 'Yesterday' ? 'yesterday' : `on ${when}`}.`}</Text>
        <PlanCard style={{ padding: gap.sm }}>
          <Plan home={{ rooms: both.rooms.slice(0, 1) }} overlay={outline} units={units} label={`The new scan drawn over ${old.name}`} style={{ height: 150 }} />
          <Text look="label" tone="accent" style={{ textAlign: 'center' }}>- - - New scan</Text>
        </PlanCard>
        <View style={{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: theme.container }}>
          {options.map((o) => <Row key={o.key} title={o.title} detail={o.detail} selected={choice === o.key} onPress={() => setChoice(o.key)} />)}
        </View>
      </ScrollView>
      <View style={{ marginTop: gap.md, alignItems: 'stretch' }}>
        <PrimaryButton label={options.find((o) => o.key === choice)!.action} onPress={() => onChoose(choice)} />
        <View style={{ alignItems: 'center' }}><LinkButton label="Keep scanning" onPress={() => onKeepScanning(choice)} /></View>
      </View>
    </CameraSheet>
  );
}
