import { useHeaderHeight } from '@react-navigation/elements';
import { useLayoutEffect, useMemo, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';

import { SegmentsView } from '../../modules/home-scanner';
import { homeArea, homeStories } from '../home/build.ts';
import { notMeasuring, tapMeasure, type Measuring } from '../home/measure.ts';
import { showArea, showLength } from '../home/units.ts';
import { changeSpace, deleteSpace, homeOf, useSettings, useSpace } from '../store';
import { BottomBar, Group, LinkButton, Model, NameTitle, Page, Plan, PlanCard, PrimaryButton, Row, SecondaryButton, Section, Text } from '../ui/parts';
import { radius, space as gap, useTheme } from '../ui/theme.ts';
import { askDelete } from './askDelete';
import type { Props } from './routes';
import { canScan } from './SpacesScreen';
import { allOf, day, plural } from './words';

export function HomeScreen({ navigation, route }: Props<'Home'>) {
  const space = useSpace(route.params.space);
  const { units } = useSettings();
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const header = useHeaderHeight();
  const [view, setView] = useState(0);
  const [measuring, setMeasuring] = useState<Measuring | null>(null);
  const [story, setStory] = useState(0);
  const id = route.params.space;
  const on = measuring !== null;
  const kind = space?.kind;

  useLayoutEffect(() => {
    navigation.setOptions({
      unstable_headerRightItems: () => [
        {
          type: 'button', label: 'Measure', accessibilityLabel: on ? 'Stop measuring' : 'Measure',
          variant: on ? 'prominent' : 'plain', icon: { type: 'sfSymbol', name: 'ruler' }, onPress: () => setMeasuring(on ? null : notMeasuring),
        },
        { type: 'button', label: 'Export', accessibilityLabel: 'Export', icon: { type: 'sfSymbol', name: 'square.and.arrow.up' }, onPress: () => navigation.navigate('Export', { space: id }) },
      ],
    });
  }, [navigation, id, on]);

  const home = useMemo(() => (space ? homeOf(space) : { rooms: [] }), [space]);
  if (!space) return <Page>{null}</Page>;
  const stories = homeStories(home);
  const floor = { rooms: home.rooms.filter((r) => r.story === (stories[story] ?? stories[0])) };
  const ceiling = Math.max(0, ...home.rooms.map((r) => r.ceiling));
  const tap = (spot: { x: number; y: number; z: number }, reach: number) =>
    setMeasuring((now) => now && tapMeasure(plan ? floor : home, now, spot, reach));
  const plan = view === 2;
  const wide = width >= 768;

  const stats = [
    [showArea(homeArea(home), units).replace(/ .*/, ''), units === 'feet' ? 'sq ft' : 'm²'],
    [String(home.rooms.length), home.rooms.length === 1 ? 'room' : 'rooms'],
    [showLength(ceiling, units), 'ceiling'],
  ];

  return (
    <Page>
      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
        <View style={wide ? { flex: 1.3, padding: gap.md, paddingTop: header + gap.sm } : { zIndex: 1, height: height * 0.42 + header, paddingTop: header + gap.sm, paddingHorizontal: gap.md }}>
          <SegmentsView
            labels={['Full walls', 'Cut walls', 'Plan']} selected={view} style={{ height: 36, width: 300, maxWidth: '100%', alignSelf: 'center' }}
            onPicked={(e) => { setView(e.nativeEvent.index); if ((e.nativeEvent.index === 2) !== plan) setMeasuring((now) => now && notMeasuring); }}
          />
          {!plan ? (
            <Model home={home} cut={view === 1} label={`3D model of ${space.name}`} style={{ flex: 1, marginTop: gap.sm }} line={measuring?.line} onPick={(spot) => spot.kind && tap(spot, 0.25)} />
          ) : (
            <PlanCard style={{ flex: 1, marginTop: gap.sm, padding: gap.xs }}>
              {stories.length > 1 && (
                <SegmentsView labels={stories.map((_, i) => `Floor ${i + 1}`)} selected={story} onPicked={(e) => setStory(e.nativeEvent.index)} style={{ height: 32 }} />
              )}
              <Plan
                home={floor} units={units} names sizes="outer" style={{ flex: 1 }}
                label={`Floor plan of ${space.name}. ${home.rooms.map((r) => `${r.name}, ${showArea(r.area, units)}`).join('. ')}`}
                measure={measuring?.line.length ? { points: measuring.line, text: measuring.meters === null ? '' : showLength(measuring.meters, units) } : undefined}
                onTap={measuring ? (p, reach) => tap({ ...p, z: 0 }, reach) : undefined}
              />
            </PlanCard>
          )}
          {measuring && (
            <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: 'absolute', bottom: -gap.sm, left: gap.md, right: gap.md, alignItems: 'center' }}>
              <View style={{ backgroundColor: theme.container, borderRadius: radius.lg, paddingVertical: gap.sm, paddingHorizontal: gap.md, boxShadow: '0 4px 16px rgba(0, 0, 0, 0.15)' }}>
                {measuring.meters === null ? (
                  <Text look="small">{measuring.spots.length ? 'Tap a second point' : 'Tap a wall, or tap two points'}</Text>
                ) : (
                  <Text look="title" style={{ textAlign: 'center' }}>
                    {showLength(measuring.meters, units)}
                    {measuring.wall ? <Text look="small" tone="muted">{`  ${measuring.wall}`}</Text> : null}
                  </Text>
                )}
              </View>
            </View>
          )}
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: gap.md, paddingTop: wide ? header + gap.sm : gap.md }}>
          <NameTitle name={space.name} ask="Name of this place" onChange={(name) => changeSpace(id, (s) => ({ ...s, name }))} />
          <Text look="small" tone="muted">{`Scanned ${day(space.updated).replace(/^[TY]/, (c) => c.toLowerCase())} · ${plural(stories.length, 'floor')}`}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: gap.lg, marginTop: gap.md }}>
            {stats.map(([value, word]) => (
              <View key={word} accessible accessibilityLabel={`${value} ${word}`}>
                <Text look="section">{value}</Text>
                <Text look="label" tone="muted">{word}</Text>
              </View>
            ))}
          </View>
          <Section>Rooms</Section>
          <Group>
            {home.rooms.map((r) => (
              <Row key={r.id} title={r.name} value={showArea(r.area, units)} chevron onPress={() => navigation.navigate('Room', { space: id, room: r.id })} />
            ))}
          </Group>
          <View style={{ alignItems: 'center', marginTop: gap.lg }}>
            <LinkButton
              label={space.kind === 'room' ? 'Delete this scan' : 'Delete this home'} tone="error"
              onPress={() => askDelete(space.name, allOf(space), () => deleteSpace(id), () => navigation.popToTop())}
            />
          </View>
        </ScrollView>
      </View>
      <BottomBar>
        <SecondaryButton label="Redesign" style={{ flex: 1, minHeight: 52 }} onPress={() => navigation.navigate('Redesign', { space: id })} />
        {canScan() && (
          <PrimaryButton
            label={kind === 'home' ? 'Continue scan' : 'Add a room'} icon="viewfinder" style={{ flex: 1 }}
            onPress={() => navigation.navigate(kind === 'home' ? 'Walk' : 'Scan', { space: id })}
          />
        )}
      </BottomBar>
    </Page>
  );
}
