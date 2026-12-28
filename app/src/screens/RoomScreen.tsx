import { useLayoutEffect, useState } from 'react';
import { Alert, ScrollView, Switch, TextInput, useWindowDimensions, View } from 'react-native';

import { fixFits, roomSize } from '../home/build.ts';
import { length } from '../home/geometry.ts';
import { wallAt } from '../home/plan.ts';
import { changeRoom, freeName, switchScan } from '../home/rooms.ts';
import type { SavedRoom } from '../home/types.ts';
import { readLength, showArea, showLength } from '../home/units.ts';
import { changeSpace, deleteSavedRoom, homeOf, joinRooms, newId, useSettings, useSpace } from '../store';
import { Group, LinkButton, NameTitle, Page, Plan, PlanCard, PrimaryButton, Row, SecondaryButton, Section, Symbol, Text } from '../ui/parts';
import { radius, space as gap, type, useTheme } from '../ui/theme.ts';
import { askDelete } from './askDelete';
import type { Props } from './routes';
import { canScan } from './SpacesScreen';
import { moment, openings, tidied } from './words';

export function RoomScreen({ navigation, route }: Props<'Room'>) {
  const { space: id, room: roomId } = route.params;
  const space = useSpace(id);
  const { units } = useSettings();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const [picked, setPicked] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [square, setSquare] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const room = space && homeOf(space).rooms.find((r) => r.id === roomId);
  const saved = space?.rooms.find((r) => r.id === roomId);

  useLayoutEffect(() => {
    navigation.setOptions({
      unstable_headerRightItems: () =>
        canScan() ? [{ type: 'button', label: 'Rescan', onPress: () => navigation.navigate('Scan', { space: id, rescan: roomId }) }] : [],
    });
  }, [navigation, id, roomId]);

  if (!space || !room || !saved) return <Page>{null}</Page>;
  const change = (edit: (r: SavedRoom) => SavedRoom) => changeSpace(id, (s) => changeRoom(s, roomId, edit));
  const wall = room.walls.find((w) => w.id === picked);
  const wide = width >= 768;

  const pick = (wallId: string) => {
    const next = room.walls.find((w) => w.id === wallId);
    if (!next) return;
    setPicked(wallId);
    setDraft(next.measured === undefined ? '' : showLength(next.measured, units, true));
    setSquare(saved.fixes[wallId]?.square ?? true);
    setError(null);
  };
  const update = (text: string) => {
    const size = readLength(text, units);
    if (!wall) return;
    if (size === null) return setError(units === 'feet' ? 'Type a length like 12′ 4″ or 148″.' : 'Type a length like 3.76 or 376 cm.');
    const fix = { length: size, square };
    if (!fixFits(space, roomId, wall.id, fix)) return setError('The walls can’t meet at this length with the others you typed. Check them, or turn off square corners.');
    change((r) => ({ ...r, fixes: { ...r.fixes, [wall.id]: fix } }));
    setPicked(null);
  };
  const forget = () => {
    if (!wall) return;
    change((r) => ({ ...r, fixes: Object.fromEntries(Object.entries(r.fixes).filter(([key]) => key !== wall.id)) }));
    setPicked(null);
  };
  const addPin = () =>
    Alert.prompt('Add pin', 'A note for this room, such as where the water shut-off is.', (text) => {
      if (text?.trim()) change((r) => ({ ...r, pins: [...r.pins, { id: newId(), text: text.trim() }] }));
    });
  const openPin = (pin: SavedRoom['pins'][number]) =>
    Alert.alert(pin.text, undefined, [
      { text: 'Remove pin', style: 'destructive', onPress: () => change((r) => ({ ...r, pins: r.pins.filter((p) => p.id !== pin.id) })) },
      { text: 'Close', style: 'cancel' },
    ]);
  const rename = (name: string) =>
    changeSpace(id, (s) => changeRoom(s, roomId, (r) => ({ ...r, name: freeName(name, s.rooms.filter((o) => o.id !== roomId).map((o) => o.name)) })));
  const remove = () => {
    // The last room takes the whole space with it.
    const last = space.rooms.length === 1;
    askDelete(room.name, last ? `This is the only room, so all of ${space.name}` : 'This room, with its scans, sizes and pins,', () => deleteSavedRoom(id, roomId),
      () => (last ? navigation.popToTop() : navigation.goBack()));
  };
  const useOther = (scanId: string) => {
    changeSpace(id, (s) => switchScan(s, roomId, scanId));
    setPicked(null);
    void joinRooms(id);
  };

  const [long, short] = roomSize(room);
  const measured = room.walls.filter((w) => w.measured !== undefined);
  const holes = openings(room);
  const plan = (
    <PlanCard style={{ padding: gap.xs }}>
      <Plan
        home={{ rooms: [room] }} units={units} sizes="walls" letters picked={picked ?? undefined} style={{ height: wide ? 460 : 280 }}
        label={`Plan of ${room.name}. ${room.walls.map((w) => `Wall ${w.label}, ${showLength(length(w), units)}`).join('. ')}`}
        actions={room.walls.map((w) => ({ name: w.id, label: `Fix wall ${w.label}` }))} onAction={pick}
        onTap={(p, reach) => { const hit = wallAt({ rooms: [room] }, p, reach * 1.4); if (hit) pick(hit.wall.id); }}
      />
      <Text look="label" tone="muted" style={{ textAlign: 'center', paddingBottom: gap.sm }}>Tap a wall to fix its length or straighten it</Text>
    </PlanCard>
  );
  const editor = wall && (
    <Group style={{ marginTop: gap.md }} lines={false}>
      <View style={{ padding: gap.md, gap: gap.md }}>
        <Text look="section" accessibilityRole="header">{`Wall ${wall.label}`}</Text>
        <View>
          <Text look="small" tone="muted" style={{ marginBottom: gap.xs }}>Your measurement</Text>
          <TextInput
            key={wall.id} autoFocus value={draft} placeholder={showLength(length(wall), units)} placeholderTextColor={theme.muted} clearButtonMode="while-editing" onChangeText={(text) => { setDraft(text); setError(null); }}
            accessibilityLabel={`Your measurement of wall ${wall.label}`} keyboardType="numbers-and-punctuation" returnKeyType="done" onSubmitEditing={(e) => update(e.nativeEvent.text)}
            style={[type.body, {
              lineHeight: undefined, color: theme.text, backgroundColor: theme.container, borderRadius: radius.md, borderWidth: 1,
              borderColor: error ? theme.error : theme.border, minHeight: 48, paddingHorizontal: gap.md,
            }]}
          />
          <Text look="small" tone={error ? 'error' : 'muted'} style={{ marginTop: gap.xs }} accessibilityLiveRegion="polite">
            {error ?? `Scan says ${showLength(wall.scanned, units)}`}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: gap.md }}>
          <Text style={{ flex: 1 }}>Keep corners square</Text>
          <Switch accessibilityLabel="Keep corners square" value={square} onValueChange={setSquare} />
        </View>
        <View style={{ flexDirection: 'row', gap: gap.sm }}>
          <SecondaryButton plain label="Cancel" style={{ flex: 1, minHeight: 52 }} onPress={() => setPicked(null)} />
          <PrimaryButton label="Update plan" style={{ flex: 1 }} onPress={() => update(draft)} />
        </View>
        {wall.measured !== undefined && <View style={{ alignItems: 'center' }}><LinkButton label="Use the scan’s length" onPress={forget} /></View>}
      </View>
    </Group>
  );

  return (
    <Page>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: gap.md, paddingBottom: gap.xxl, ...(wide && { flexDirection: 'row', gap: gap.lg }) }}
      >
        <View style={wide ? { flex: 1.2 } : undefined}>
          <NameTitle look="large" name={room.name} ask="Room name" onChange={rename} />
          <Text look="small" tone="muted" style={{ marginBottom: gap.md }}>{`${showArea(room.area, units)} · ceiling ${showLength(room.ceiling, units)}`}</Text>
          {plan}
          {editor}
        </View>
        <View style={wide ? { flex: 1 } : undefined}>
          <Section>Measurements</Section>
          <Group>
            <Row title="Length" value={showLength(long, units)} />
            <Row title="Width" value={showLength(short, units)} />
            {measured.map((w) => (
              <Row key={w.id} title={`Wall ${w.label}`} detail={`Measured by you · scan ${showLength(w.scanned, units)}`} value={showLength(length(w), units, true)} onPress={() => pick(w.id)} />
            ))}
            {holes ? <Row title="Openings" value={holes} /> : null}
            <Row
              title="Tidy walls" detail={saved.tidy ? tidied(room.tidied) ?? 'Nothing needed tidying' : 'Showing the walls as scanned'}
              trailing={<Switch accessibilityLabel="Tidy walls" value={saved.tidy} onValueChange={(tidy) => { setPicked(null); change((r) => ({ ...r, tidy })); }} />}
            />
          </Group>
          {saved.others.length > 0 && (
            <>
              <Section>Scans</Section>
              <Group>
                <Row title={moment(saved.scan.date)} selected />
                {saved.others.map((s) => (
                  <Row key={s.id} title={moment(s.date)} trailing={<SecondaryButton plain label="Use" onPress={() => useOther(s.id)} />} />
                ))}
              </Group>
            </>
          )}
          <Section>Pins</Section>
          {saved.pins.length > 0 && (
            <Group>
              {saved.pins.map((pin) => <Row key={pin.id} title={pin.text} leading={<Symbol name="mappin" size={18} color={theme.accent} />} onPress={() => openPin(pin)} />)}
            </Group>
          )}
          <SecondaryButton icon="plus" label="Add pin" style={{ marginTop: gap.md, alignSelf: 'flex-start' }} onPress={addPin} />
          <View style={{ alignItems: 'center', marginTop: gap.lg }}>
            <LinkButton label="Delete this room" tone="error" onPress={remove} />
          </View>
        </View>
      </ScrollView>
    </Page>
  );
}
