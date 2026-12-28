import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { buildHome } from '../home/build.ts';
import { sampleSpace } from '../home/sample.ts';
import { changeSettings } from '../store';
import { BottomBar, Model, Page, PrimaryButton, Text } from '../ui/parts';
import { space } from '../ui/theme.ts';
import type { Props } from './routes';

const sample = buildHome(sampleSpace);
export function WelcomeScreen({ navigation }: Props<'Welcome'>) {
  const insets = useSafeAreaInsets();
  return (
    <Page>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, paddingBottom: space.lg, width: '100%', maxWidth: 600, alignSelf: 'center' }}>
        <Model home={sample} still label="A small 3D model of a home" style={{ height: 270 }} />
        <Text look="large" accessibilityRole="header" style={{ textAlign: 'center' }}>Your space, measured.</Text>
        <Text tone="muted" style={{ textAlign: 'center', marginTop: space.sm, marginBottom: space.lg }}>
          Walk around with your iPhone and watch your home appear in 3D.
        </Text>
      </ScrollView>
      <Text look="label" tone="muted" style={{ textAlign: 'center', paddingHorizontal: space.lg }}>
        Requires iPhone Pro or iPad Pro with LiDAR. Scans stay on your device.
      </Text>
      <BottomBar>
        <PrimaryButton label="Start" style={{ flex: 1 }} onPress={() => { changeSettings({ welcomed: true }); navigation.replace('Spaces'); }} />
      </BottomBar>
    </Page>
  );
}
