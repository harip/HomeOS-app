import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Appearance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ExportScreen } from './src/screens/ExportScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { RedesignScreen } from './src/screens/RedesignScreen';
import { RoomScreen } from './src/screens/RoomScreen';
import type { Routes } from './src/screens/routes';
import { ScanScreen } from './src/screens/ScanScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SpacesScreen } from './src/screens/SpacesScreen';
import { WalkScreen } from './src/screens/WalkScreen';
import { WelcomeScreen } from './src/screens/WelcomeScreen';
import { load, useSettings } from './src/store';
import { useTheme } from './src/ui/theme.ts';

load();
const Stack = createNativeStackNavigator<Routes>();

export default function App() {
  const theme = useTheme();
  const { welcomed, dark } = useSettings();
  // System parts, such as alerts, glass and the keyboard, follow the same choice.
  useEffect(() => Appearance.setColorScheme(dark ? 'dark' : 'light'), [dark]);
  const base = theme.dark ? DarkTheme : DefaultTheme;
  const colors = { ...base.colors, primary: theme.accent, background: theme.surface, card: theme.surface, text: theme.text, border: theme.separator };
  return (
    <SafeAreaProvider>
      <NavigationContainer theme={{ ...base, colors }}>
        <StatusBar style={dark ? 'light' : 'dark'} />
        <Stack.Navigator
          initialRouteName={welcomed ? 'Spaces' : 'Welcome'}
          screenOptions={{ headerTransparent: true, headerBackButtonDisplayMode: 'minimal', headerTitleStyle: { color: theme.text } }}
        >
          <Stack.Screen name="Welcome" component={WelcomeScreen} options={{ headerShown: false }} />
          <Stack.Screen name="Spaces" component={SpacesScreen} options={{ headerLargeTitleEnabled: true }} />
          <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings' }} />
          <Stack.Screen name="Scan" component={ScanScreen} options={{ headerShown: false, gestureEnabled: false, animation: 'fade', statusBarStyle: 'light' }} />
          <Stack.Screen name="Walk" component={WalkScreen} options={{ headerShown: false, gestureEnabled: false, animation: 'fade', statusBarStyle: 'light' }} />
          <Stack.Screen name="Home" component={HomeScreen} options={{ title: '' }} />
          <Stack.Screen name="Room" component={RoomScreen} options={{ title: '' }} />
          <Stack.Screen name="Export" component={ExportScreen} options={{ headerShown: false, presentation: 'formSheet', sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: true }} />
          <Stack.Screen name="Redesign" component={RedesignScreen} options={{ title: '' }} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
