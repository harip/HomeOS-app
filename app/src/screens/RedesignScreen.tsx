import { useLayoutEffect, useMemo, useState } from 'react';
import { ActionSheetIOS, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';

import { SegmentsView, type Picked } from '../../modules/home-scanner';
import { homeStories } from '../home/build.ts';
import { addedIds, addOpening, applyDesign, furniture, placeThing, removedWalls, removeWall, wallById } from '../home/design.ts';
import { inside, type Point } from '../home/geometry.ts';
import { wallAt } from '../home/plan.ts';
import type { Change, Design, Room, Wall } from '../home/types.ts';
import { changeSpace, homeOf, newId, useSettings, useSpace } from '../store';
import { Group, Model, Page, Plan, PlanCard, PrimaryButton, Row, Section, SecondaryButton, Symbol, Text } from '../ui/parts';
import { radius, space as gap, useTheme } from '../ui/theme.ts';
import type { Props } from './routes';

type Tool = 'wall' | 'door' | 'window' | 'thing';
const tools: { key: Tool; label: string; icon: string; hint: string }[] = [
  { key: 'wall', label: 'Walls', icon: 'square.split.2x1', hint: 'Tap a wall to remove it' },
  { key: 'door', label: 'Doors', icon: 'door.left.hand.open', hint: 'Tap a wall where the door should go' },
  { key: 'window', label: 'Windows', icon: 'window.vertical.closed', hint: 'Tap a wall where the window should go' },
  { key: 'thing', label: 'Furniture', icon: 'sofa', hint: 'Tap the floor where it should go' },
];

export function RedesignScreen({ navigation, route }: Props<'Redesign'>) {
  const id = route.params.space;
  const space = useSpace(id);
  const { units } = useSettings();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const [view, setView] = useState(1);
  const [look, setLook] = useState(1);
  const [story, setStory] = useState(0);
  const [tool, setTool] = useState<Tool | null>(null);
  const [piece, setPiece] = useState(0);
  const [asked, setAsked] = useState<Change | null>(null);
  const [note, setNote] = useState<string | null>(null);

  // The design is a copy, saved with its first change. Later scans never alter it.
  const [fresh] = useState<Design | null>(() => (space ? { id: newId(), name: 'My design', base: homeOf(space), changes: [] } : null));
  const design = space?.designs[0] ?? fresh;
  const changes = design?.changes.length ?? 0;
  const save = (next: Change[]) => {
    if (design) changeSpace(id, (s) => ({ ...s, designs: [{ ...design, changes: next }] }));
  };

  useLayoutEffect(() => {
    navigation.setOptions({
      unstable_headerRightItems: () => [
        { type: 'button', label: 'Undo', accessibilityLabel: 'Undo', disabled: changes === 0 || view === 0, icon: { type: 'sfSymbol', name: 'arrow.uturn.backward' }, onPress: () => save(design!.changes.slice(0, -1)) },
        { type: 'button', label: 'Export', onPress: () => navigation.navigate('Export', { space: id, design: changes > 0 }) },
      ],
    });
  });

  const home = useMemo(() => (design ? applyDesign(design) : { rooms: [] }), [design]);
  const all = useMemo(() => (design ? homeStories(design.base) : []), [design]);
  const level = all[story] ?? all[0];
  const shown = useMemo(() => {
    const onLevel = (h: typeof home) => ({ rooms: h.rooms.filter((r) => r.story === level) });
    return { base: design ? onLevel(design.base) : home, now: onLevel(home) };
  }, [design, home, level]);
  if (!space || !design) return <Page>{null}</Page>;
  const scanned = view === 0;
  const flat = look === 2;
  const wide = width >= 768;

  const choose = (next: Tool) => {
    setView(1);
    setAsked(null);
    setNote(null);
    if (next !== 'thing') return setTool(tool === next ? null : next);
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Add furniture', options: [...furniture.map((f) => f.name), 'Cancel'], cancelButtonIndex: furniture.length },
      (index) => { if (index < furniture.length) { setPiece(index); setTool('thing'); } },
    );
  };
  const place = (p: Point) => {
    const room = shown.now.rooms.find((r) => inside(p, r.floor));
    if (!room) return setNote('Tap inside a room.');
    const thing = placeThing(room, furniture[piece], p, newId());
    save([...design.changes, { kind: 'thing', room: room.id, label: `${thing.kind} added in ${room.name}`, thing }]);
    setTool(null);
  };
  const change = (hit: { room: Room; wall: Wall } | null, p: Point) => {
    if (!hit) return setNote('Tap closer to a wall.');
    if (tool === 'wall') return setAsked(removeWall(home, hit.room, hit.wall));
    const added = addOpening(hit.room, hit.wall, p, tool === 'door' ? 'door' : 'window', newId());
    if (!added) return setNote('There isn’t enough room on this wall.');
    save([...design.changes, added]);
    setTool(null);
  };
  const tap = (p: Point, reach: number) => {
    setNote(null);
    if (tool === 'thing') place(p);
    else change(wallAt(shown.now, p, reach * 1.2), p);
  };
  // In 3D, only what the person can see counts. A wall in front hides the floor behind it.
  const pick = (spot: Picked) => {
    if (!tool || scanned) return;
    setNote(null);
    if (tool !== 'thing') change(wallById(shown.now, spot.id) ?? (spot.kind ? wallAt(shown.now, spot, 0.3) : null), spot);
    else if (spot.kind === 'floor') place(spot);
    else setNote(look === 0 ? 'Tap an empty bit of floor. Cut walls makes it easier to reach.' : 'Tap an empty bit of floor.');
  };

  const active = tools.find((t) => t.key === tool);
  const picked = asked?.kind === 'remove' ? asked.ids : undefined;
  const label = scanned ? `${space.name} as scanned` : `${design.name}. ${design.changes.map((c) => c.label).join('. ')}`;
  const box = { height: wide ? 560 : 340 };
  const hint = (note ?? active?.hint) && !asked && !scanned && (
    <Text look="small" tone={note ? 'warning' : 'accent'} style={{ textAlign: 'center', paddingVertical: gap.sm }} accessibilityLiveRegion="polite">{note ?? active?.hint}</Text>
  );
  const floors = all.length > 1 && (
    <SegmentsView labels={all.map((_, i) => `Floor ${i + 1}`)} selected={story} onPicked={(e) => { setStory(e.nativeEvent.index); setAsked(null); }} style={{ height: 32 }} />
  );
  const drawing = flat ? (
    <PlanCard style={{ padding: gap.xs }}>
      {floors}
      <Plan
        home={scanned ? shown.base : shown.now} units={units} names sizes="outer" picked={picked?.[0]}
        added={scanned ? undefined : addedIds(design)} removed={scanned ? undefined : removedWalls({ ...design, base: shown.base })}
        label={label} style={box} onTap={!scanned && tool ? tap : undefined}
      />
      {hint}
    </PlanCard>
  ) : (
    <View>
      {floors}
      <Model
        home={scanned ? shown.base : shown.now} before={scanned ? undefined : shown.base} cut={look === 1} picked={picked}
        label={`3D model. ${label}`} style={box} onPick={pick}
      />
      {hint}
    </View>
  );

  return (
    <Page>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: gap.md, ...(wide && { flexDirection: 'row', gap: gap.lg }) }}>
        <View style={wide ? { flex: 1.4 } : undefined}>
          <SegmentsView labels={['As scanned', 'Design']} selected={view} onPicked={(e) => { setView(e.nativeEvent.index); setAsked(null); }} style={{ height: 36, marginBottom: gap.md }} />
          <SegmentsView labels={['Full walls', 'Cut walls', 'Plan']} selected={look} onPicked={(e) => setLook(e.nativeEvent.index)} style={{ height: 32, marginBottom: gap.sm }} />
          {drawing}
          {asked && (
            <Group style={{ marginTop: gap.md }} lines={false}>
              <View style={{ padding: gap.md, gap: gap.md }}>
                <Text look="title">{asked.label.replace('Wall removed', 'Remove the wall').replace(/^(Wall \S+) removed/, 'Remove $1').replace('Remove Wall', 'Remove wall')}?</Text>
                <Warning />
                <View style={{ flexDirection: 'row', gap: gap.sm }}>
                  <SecondaryButton plain label="Cancel" style={{ flex: 1, minHeight: 52 }} onPress={() => setAsked(null)} />
                  <PrimaryButton label="Remove wall" style={{ flex: 1 }} onPress={() => { save([...design.changes, asked]); setAsked(null); setTool(null); }} />
                </View>
              </View>
            </Group>
          )}
        </View>
        <View style={wide ? { flex: 1 } : { marginTop: gap.lg }}>
          <Text look="headline" accessibilityRole="header">{scanned ? 'As scanned' : design.name}</Text>
          <Text look="small" tone="muted">{scanned ? `${space.name}, exactly as you scanned it.` : `A copy of ${space.name}. Your scan never changes.`}</Text>
          {!scanned && (
            <>
              <Section>Changes</Section>
              {changes === 0 ? (
                <Text tone="muted">Nothing changed yet. Choose a tool below to begin.</Text>
              ) : (
                <Group>
                  {design.changes.map((c, i) => (
                    <Row key={i} title={c.label} leading={<Symbol name={c.kind === 'remove' ? 'minus.circle' : 'plus.circle'} size={20} color={c.kind === 'remove' ? theme.error : theme.accent} />} />
                  ))}
                </Group>
              )}
              {!asked && design.changes.some((c) => c.kind === 'remove') && <View style={{ marginTop: gap.md }}><Warning /></View>}
            </>
          )}
        </View>
      </ScrollView>
      <Tools active={tool} onChoose={choose} />
    </Page>
  );
}

function Warning() {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: gap.sm }}>
      <Symbol name="exclamationmark.triangle" size={16} color={theme.warning} />
      <Text look="small" tone="warning" style={{ flex: 1 }}>HomeOS can’t see inside walls. Check with a builder before removing one.</Text>
    </View>
  );
}

function Tools({ active, onChoose }: { active: Tool | null; onChoose: (tool: Tool) => void }) {
  const theme = useTheme();
  return (
    <View style={{ paddingHorizontal: gap.md, paddingBottom: gap.lg, paddingTop: gap.sm, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
      <Group lines={false}>
        <View style={{ flexDirection: 'row', padding: gap.xs }}>
          {tools.map((t) => (
            <Pressable
              key={t.key} accessibilityRole="button" accessibilityState={{ selected: active === t.key }} onPress={() => onChoose(t.key)}
              style={({ pressed }) => ({ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: active === t.key || pressed ? theme.fill : undefined })}
            >
              <Symbol name={t.icon} size={20} color={active === t.key ? theme.accent : theme.text} />
              <Text look="label" tone={active === t.key ? 'accent' : 'text'} numberOfLines={1} maxFontSizeMultiplier={1.6}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
      </Group>
    </View>
  );
}
