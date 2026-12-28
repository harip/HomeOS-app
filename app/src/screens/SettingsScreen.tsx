import { ScrollView, Share, Switch } from 'react-native';

import { native, SegmentsView } from '../../modules/home-scanner';
import { changeSettings, useSettings } from '../store';
import { Group, Page, Row, Symbol, Text } from '../ui/parts';
import { space, useTheme } from '../ui/theme.ts';

const units = ['feet', 'meters'] as const;

export function SettingsScreen() {
  const theme = useTheme();
  const settings = useSettings();
  const log = native.logFile();
  return (
    <Page>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.md, width: '100%', maxWidth: 600, alignSelf: 'center' }}>
        <Group>
          <Row
            title="Dark mode" leading={<Symbol name="moon" size={20} color={theme.accent} />}
            trailing={<Switch accessibilityLabel="Dark mode" value={settings.dark} onValueChange={(dark) => changeSettings({ dark })} />}
          />
          <Row
            title="Sizes" leading={<Symbol name="ruler" size={20} color={theme.accent} />}
            trailing={<SegmentsView labels={['Feet', 'Meters']} selected={units.indexOf(settings.units)} onPicked={(e) => changeSettings({ units: units[e.nativeEvent.index] })} style={{ width: 160, height: 36 }} />}
          />
        </Group>
        {log && (
          <>
            <Group style={{ marginTop: space.lg }}>
              <Row title="Share scan report" leading={<Symbol name="square.and.arrow.up" size={20} color={theme.accent} />} chevron onPress={() => void native.report().then((url) => Share.share({ url })).catch(() => Share.share({ url: log }))} />
            </Group>
            <Text look="small" tone="muted" style={{ marginTop: space.sm, marginHorizontal: space.md }}>The report has your last 6 scans: the shape of your rooms, the furniture and where you walked. It has no pictures. It stays on this phone unless you share it.</Text>
          </>
        )}
      </ScrollView>
    </Page>
  );
}
