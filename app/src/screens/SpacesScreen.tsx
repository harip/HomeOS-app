import { useLayoutEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';

import { native } from '../../modules/home-scanner';
import { homeArea } from '../home/build.ts';
import type { Space } from '../home/types.ts';
import { showArea } from '../home/units.ts';
import { createSpace, deleteSpace, homeOf, useSettings, useSpaces } from '../store';
import { Group, LinkButton, Page, Plan, Row, SecondaryButton, Symbol, Text } from '../ui/parts';
import { primary, radius, space, useTheme } from '../ui/theme.ts';
import { askDelete } from './askDelete';
import type { Props } from './routes';
import { allOf, day, plural, roomCount } from './words';

/** The Simulator has no LiDAR, but plays back a sample scan in development. */
export const canScan = () => native.deviceInfo().supported || __DEV__;

export function SpacesScreen({ navigation }: Props<'Spaces'>) {
  const theme = useTheme();
  const spaces = useSpaces().filter((s) => s.rooms.length > 0);
  const [picking, setDeleting] = useState(false);
  const deleting = picking && spaces.length > 0;
  const { units } = useSettings();
  const active = spaces.filter((s) => !s.done);
  const others = spaces.filter((s) => s.done);

  useLayoutEffect(() => {
    navigation.setOptions({
      unstable_headerRightItems: () => [
        { type: 'button', label: 'Settings', accessibilityLabel: 'Settings', icon: { type: 'sfSymbol', name: 'gearshape' }, onPress: () => navigation.navigate('Settings') },
      ],
    });
  }, [navigation]);

  const start = (kind: 'home' | 'room') => {
    if (!canScan()) return Alert.alert('This device can’t scan', 'Scanning needs an iPhone Pro or iPad Pro with LiDAR.');
    const { id } = createSpace(kind === 'home' ? 'Home' : 'Room', kind);
    navigation.navigate(kind === 'home' ? 'Walk' : 'Scan', { space: id });
  };

  const open = (s: Space) =>
    deleting ? askDelete(s.name, allOf(s), () => deleteSpace(s.id)) : navigation.navigate('Home', { space: s.id });
  const trash = <Symbol name="trash" size={20} color={theme.error} />;

  return (
    <Page>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingHorizontal: space.md, paddingBottom: space.lg, width: '100%', maxWidth: 700, alignSelf: 'center' }}>
        <Text look="headline" accessibilityRole="header" style={{ marginTop: space.md }}>What do you want to scan?</Text>
        <View style={{ flexDirection: 'row', gap: space.md, marginTop: space.md }}>
          <Choice icon="house.fill" title="Whole house" detail="Just walk around" onPress={() => start('home')} />
          <Choice icon="bed.double.fill" title="One room" detail="Scan a single room" onPress={() => start('room')} />
        </View>
        <Text look="small" tone="muted" style={{ marginTop: space.md, textAlign: 'center' }}>Turn on the lights and open the doors first.</Text>
        {spaces.length > 0 && (
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.md }}>
            <Text look="section" accessibilityRole="header" style={{ marginTop: space.xl, flexShrink: 1 }}>{deleting ? 'Tap a scan to delete it' : 'Your scans'}</Text>
            <LinkButton label={deleting ? 'Done' : 'Delete'} tone={deleting ? 'accent' : 'error'} onPress={() => setDeleting(!deleting)} />
          </View>
        )}
        {active.map((s) => (
          <Group key={s.id} style={{ marginBottom: space.md }}>
            <Row
              title={s.name} detail={`In progress · ${plural(s.rooms.length, 'room')} scanned`} leading={<Thumb of={s} />}
              trailing={deleting ? trash : <SecondaryButton plain label="Resume" onPress={() => navigation.navigate(s.kind === 'home' ? 'Walk' : 'Scan', { space: s.id })} />}
              label={deleting ? `Delete ${s.name}` : undefined} onPress={() => open(s)}
            />
          </Group>
        ))}
        {others.length > 0 && (
          <Group>
            {others.map((s) => (
              <Row
                key={s.id} title={s.name} detail={`${roomCount(s)} · ${showArea(homeArea(homeOf(s)), units)} · ${day(s.updated)}`}
                leading={<Thumb of={s} />} chevron={!deleting} trailing={deleting ? trash : undefined}
                label={deleting ? `Delete ${s.name}` : undefined} onPress={() => open(s)}
              />
            ))}
          </Group>
        )}
      </ScrollView>
    </Page>
  );
}

/** A big button that anyone can understand. */
function Choice({ icon, title, detail, onPress }: { icon: string; title: string; detail: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={`${title}. ${detail}`} onPress={onPress}
      style={({ pressed }) => ({
        flex: 1, minHeight: 168, borderRadius: radius.xl, borderCurve: 'continuous', padding: space.md, gap: space.xs,
        alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? primary.pressed : primary.fill,
      })}
    >
      <Symbol name={icon} size={44} color={primary.text} />
      <Text look="section" style={{ color: primary.text, textAlign: 'center', marginTop: space.sm }}>{title}</Text>
      <Text look="small" style={{ color: primary.text, textAlign: 'center' }}>{detail}</Text>
    </Pressable>
  );
}

function Thumb({ of: s }: { of: Space }) {
  const theme = useTheme();
  return (
    <View style={{ width: 60, height: 60, borderRadius: radius.md, backgroundColor: theme.container, overflow: 'hidden' }} accessibilityElementsHidden>
      <Plan home={homeOf(s)} units="feet" label="" style={{ flex: 1 }} />
    </View>
  );
}
