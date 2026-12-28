// Values come from DESIGN.md. Change them there first.
import type { TextStyle } from 'react-native';

import { darkPlan, lightPlan, type PlanColors } from '../home/plan.ts';
import { useSettings } from '../store';

const light = {
  dark: false,
  surface: '#FAFBFD',
  container: '#FFFFFF',
  glassEdge: 'rgba(255, 255, 255, 0.95)',
  fill: 'rgba(118, 118, 128, 0.12)',
  text: '#000000',
  muted: '#6E6E73',
  accent: '#0062C4',
  separator: 'rgba(60, 60, 67, 0.2)',
  border: '#86868B',
  error: '#C41E26',
  success: '#1E7B34',
  warning: '#8A5300',
  shadow: '0 6px 20px rgba(40, 60, 100, 0.08)',
  plan: lightPlan as PlanColors,
};

const dark: typeof light = {
  dark: true,
  surface: '#000000',
  container: '#1C1C1E',
  glassEdge: 'rgba(255, 255, 255, 0.16)',
  fill: 'rgba(118, 118, 128, 0.32)',
  text: '#F5F5F7',
  muted: '#A1A1A6',
  accent: '#5CB8FF',
  separator: '#38383A',
  border: '#7C7C80',
  error: '#FF6961',
  success: '#30D158',
  warning: '#FFD60A',
  shadow: '0 0 0 rgba(0, 0, 0, 0)',
  plan: darkPlan,
};

export type Theme = typeof light;
export const useTheme = (): Theme => (useSettings().dark ? dark : light);

/** The camera screen looks the same in light and dark mode. */
export const camera = { blue: '#0A84FF', green: '#30D158', text: '#FFFFFF', track: 'rgba(255, 255, 255, 0.3)' };
export const primary = { fill: '#0066CC', pressed: '#0055AA', text: '#FFFFFF' };

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };
export const radius = { sm: 8, md: 12, lg: 18, xl: 28, full: 9999 };

const style = (fontSize: number, fontWeight: TextStyle['fontWeight'], line: number, spacing: number): TextStyle => ({
  fontSize, fontWeight, lineHeight: Math.round(fontSize * line), letterSpacing: fontSize * spacing,
});
export const type = {
  large: style(34, '700', 1.2, -0.022),
  headline: style(28, '700', 1.21, -0.02),
  section: style(20, '600', 1.25, -0.015),
  title: style(17, '600', 1.3, -0.01),
  body: style(17, '400', 1.47, -0.01),
  small: style(15, '400', 1.4, -0.01),
  label: style(13, '400', 1.38, 0),
};
