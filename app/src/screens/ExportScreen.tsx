import { useState } from 'react';
import { Alert, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { native, SegmentsView } from '../../modules/home-scanner';
import { blueprint, planImage } from '../home/blueprint.ts';
import { applyDesign } from '../home/design.ts';
import { homeSolids, printSize, printSolids, stl } from '../home/solids.ts';
import type { Home } from '../home/types.ts';
import type { Units } from '../home/units.ts';
import { homeOf, useSettings, useSpace } from '../store';
import { Group, PrimaryButton, Row, Section, Symbol, Text } from '../ui/parts';
import { space as gap, useTheme } from '../ui/theme.ts';
import type { Props } from './routes';

type Format = 'pdf' | 'png' | 'usdz' | 'stl';
const formats: { key: Format; icon: string; title: string; detail: string; action: string }[] = [
  { key: 'pdf', icon: 'doc.richtext', title: 'Blueprint', detail: 'PDF, to scale with every size', action: 'Export blueprint' },
  { key: 'png', icon: 'photo', title: 'Floor plan image', detail: 'PNG', action: 'Export image' },
  { key: 'usdz', icon: 'cube', title: '3D model', detail: 'USDZ, opens on iPhone and Mac', action: 'Export 3D model' },
  { key: 'stl', icon: 'printer', title: '3D print', detail: 'STL, in millimeters', action: 'Export STL' },
];
const scales = [200, 100, 50];
const minWall = 2;

async function write(format: Format, home: Home, name: string, source: string, scale: number, units: Units, title: string) {
  const date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  if (format === 'pdf') return native.writePdf(`${name} blueprint.pdf`, JSON.stringify(blueprint(home, { name: title, source, date }, units)));
  if (format === 'png') return native.writePng(`${name} plan.png`, JSON.stringify(planImage(home, units)));
  if (format === 'usdz') return native.writeModel(`${name}.usdz`, JSON.stringify(homeSolids(home)));
  return native.writeText(`${name} 1-${scale}.stl`, stl(printSolids(home, { scale, minWall })));
}

export function ExportScreen({ route }: Props<'Export'>) {
  const space = useSpace(route.params.space);
  const { units } = useSettings();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [source, setSource] = useState(route.params.design ? 1 : 0);
  const [format, setFormat] = useState<Format>('pdf');
  const [scale, setScale] = useState(1);
  const [busy, setBusy] = useState(false);
  if (!space) return null;

  const design = space.designs[0];
  const home = source === 1 && design ? applyDesign(design) : homeOf(space);
  const from = source === 1 && design ? design.name : 'As scanned';
  const size = format === 'stl' ? printSize(printSolids(home, { scale: scales[scale], minWall })) : null;
  const long = (mm: number) => (units === 'feet' ? `${(mm / 25.4).toFixed(1)}″` : `${Math.round(mm)} mm`);

  const run = async () => {
    setBusy(true);
    try {
      const url = await write(format, home, from === 'As scanned' ? space.name : `${space.name}, ${from}`, from, scales[scale], units, space.name);
      await Share.share({ url });
    } catch (error) {
      Alert.alert('The export didn’t work', error instanceof Error ? error.message : String(error));
    }
    setBusy(false);
  };

  return (
    <ScrollView style={{ backgroundColor: theme.surface }} contentContainerStyle={{ padding: gap.lg, paddingBottom: Math.max(insets.bottom, gap.lg) }}>
      <Text look="headline" accessibilityRole="header" style={{ marginBottom: gap.md }}>{`Export ${space.name}`}</Text>
      {design && (
        <SegmentsView labels={['As scanned', design.name]} selected={source} onPicked={(e) => setSource(e.nativeEvent.index)} style={{ height: 36, marginBottom: gap.md }} />
      )}
      <Group>
        {formats.map((f) => (
          <Row key={f.key} title={f.title} detail={f.detail} leading={<Symbol name={f.icon} size={20} color={theme.accent} />} selected={format === f.key} onPress={() => setFormat(f.key)} />
        ))}
      </Group>
      {size && (
        <>
          <Section>Print settings</Section>
          <SegmentsView labels={scales.map((s) => `1:${s}`)} selected={scale} onPicked={(e) => setScale(e.nativeEvent.index)} style={{ height: 36, marginBottom: gap.md }} />
          <Group>
            <Row title="Model size" value={`${long(size.width)} × ${long(size.depth)} × ${long(size.height)}`} />
            <Row title="Minimum wall" value={`${minWall} mm`} />
          </Group>
        </>
      )}
      <View style={{ marginTop: gap.lg }}>
        <PrimaryButton label={busy ? 'Preparing the file' : formats.find((f) => f.key === format)!.action} disabled={busy} onPress={run} />
      </View>
    </ScrollView>
  );
}
