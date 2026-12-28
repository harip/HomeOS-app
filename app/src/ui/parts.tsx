import { Children, Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo, Alert, Animated, Easing, Pressable, StyleSheet, Text as RNText, useAnimatedValue, View,
  type LayoutChangeEvent, type StyleProp, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DrawingView, GlassView, ModelView, SymbolView, type ModelRef, type Picked } from '../../modules/home-scanner';
import type { Point } from '../home/geometry.ts';
import type { Spot } from '../home/measure.ts';
import { drawPlan, type PlanOptions } from '../home/plan.ts';
import { cutOff, homeSolids } from '../home/solids.ts';
import type { Home } from '../home/types.ts';
import { primary, radius, space, type, useTheme } from './theme.ts';

type Tone = 'text' | 'muted' | 'accent' | 'success' | 'warning' | 'error';

export function Text({ look = 'body', tone = 'text', style, ...rest }: TextProps & { look?: keyof typeof type; tone?: Tone }) {
  const theme = useTheme();
  return <RNText {...rest} style={[type[look], { color: theme[tone] }, style]} />;
}

export function Symbol({ name, size = 17, color, weight }: { name: string; size?: number; color: string; weight?: 'medium' | 'semibold' }) {
  return <SymbolView name={name} size={size} color={color} weight={weight ?? 'regular'} style={{ width: size * 1.6, height: size * 1.4 }} />;
}

/** The page: a very light surface with three faint colors behind it. */
export function Page({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <View style={[{ flex: 1, backgroundColor: theme.surface }, style]}>
      {!theme.dark && <View pointerEvents="none" style={[StyleSheet.absoluteFill, haze]} />}
      {children}
    </View>
  );
}
const haze = {
  experimental_backgroundImage:
    'radial-gradient(circle 340px at 5% 12%, #E6EFFB, #E6EFFB00), radial-gradient(circle 320px at 100% 48%, #E8F3F6, #E8F3F600), radial-gradient(circle 340px at 12% 92%, #F0ECF9, #F0ECF900)',
} as ViewStyle;

/** A glass group. Its rows are separated by thin lines. */
export function Group({ children, style, lines = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; lines?: boolean }) {
  const theme = useTheme();
  const rows = Children.toArray(children);
  return (
    <View style={[{ borderRadius: radius.lg, borderCurve: 'continuous', boxShadow: theme.shadow }, style]}>
      <View style={{ borderRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth * 2, borderColor: theme.glassEdge }}>
        <GlassView style={StyleSheet.absoluteFill} />
        {rows.map((row, i) => (
          <Fragment key={i}>
            {lines && i > 0 && <View style={{ height: StyleSheet.hairlineWidth, marginLeft: space.md, backgroundColor: theme.separator }} />}
            {row}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

type RowProps = {
  title: string;
  detail?: string;
  value?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  tone?: Tone;
  onPress?: () => void;
  selected?: boolean;
  chevron?: boolean;
  /** What VoiceOver says instead of the title and detail. */
  label?: string;
};

export function Row({ title, detail, value, leading, trailing, tone, onPress, selected, chevron, label }: RowProps) {
  const theme = useTheme();
  const content = (
    <>
      {leading}
      <View style={{ flex: 1, gap: 2 }}>
        <Text tone={tone}>{title}</Text>
        {detail ? <Text look="small" tone="muted">{detail}</Text> : null}
      </View>
      {value ? <Text tone="muted" style={{ flexShrink: 1, textAlign: 'right' }}>{value}</Text> : null}
      {trailing}
      {selected && <Symbol name="checkmark" size={16} weight="semibold" color={theme.accent} />}
      {chevron && <Symbol name="chevron.right" size={13} weight="semibold" color={theme.border} />}
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.fill }]}
    >
      {content}
    </Pressable>
  );
}

export const Section = ({ children }: { children: string }) => (
  <Text look="section" accessibilityRole="header" style={{ marginTop: space.xl, marginBottom: space.sm }}>{children}</Text>
);

/** A page title that can be renamed with a tap. */
export function NameTitle({ name, ask, onChange, look = 'headline' }: { look?: 'headline' | 'large'; name: string; ask: string; onChange: (name: string) => void }) {
  const theme = useTheme();
  const rename = () => Alert.prompt(ask, undefined, (text) => { if (text?.trim()) onChange(text.trim()); }, 'plain-text', name);
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={name} accessibilityHint="Changes the name" onPress={rename}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.xs, opacity: pressed ? 0.5 : 1 })}
    >
      <Text look={look} style={{ flexShrink: 1 }}>{name}</Text>
      <Symbol name="pencil" size={17} color={theme.accent} />
    </Pressable>
  );
}

type ButtonProps = { label: string; onPress: () => void; disabled?: boolean; icon?: string; style?: StyleProp<ViewStyle> };

export function PrimaryButton({ label, onPress, disabled, icon, style }: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primary, { backgroundColor: pressed ? primary.pressed : primary.fill, opacity: disabled ? 0.45 : 1 }, style,
      ]}
    >
      {icon && <Symbol name={icon} color={primary.text} weight="semibold" />}
      <Text look="title" style={{ color: primary.text, textAlign: 'center', flexShrink: 1 }}>{label}</Text>
    </Pressable>
  );
}

/** `plain` is for buttons that already sit on glass. */
export function SecondaryButton({ label, onPress, disabled, icon, style, plain }: ButtonProps & { plain?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.secondary,
        { opacity: disabled ? 0.45 : pressed ? 0.7 : 1 },
        plain ? { backgroundColor: theme.fill } : { boxShadow: theme.shadow },
        style,
      ]}
    >
      {!plain && (
        <View style={[StyleSheet.absoluteFill, { borderRadius: radius.full, overflow: 'hidden', borderWidth: 1, borderColor: theme.glassEdge }]}>
          <GlassView style={StyleSheet.absoluteFill} />
        </View>
      )}
      {icon && <Symbol name={icon} color={theme.accent} weight="medium" />}
      <Text look="title" tone="accent" style={{ textAlign: 'center', flexShrink: 1 }}>{label}</Text>
    </Pressable>
  );
}

export function LinkButton({ label, onPress, tone = 'accent' }: { label: string; onPress: () => void; tone?: Tone }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
      <Text look="title" tone={tone}>{label}</Text>
    </Pressable>
  );
}

/** A round glass button over the camera. */
export function CameraButton({ icon, label, onPress, disabled, on }: { icon: string; label: string; onPress: () => void; disabled?: boolean; on?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, selected: on }}
      disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.round, on && { backgroundColor: '#FFFFFF' }, { opacity: disabled ? 0.45 : pressed ? 0.7 : 1 }]}
    >
      {!on && <GlassView kind="camera" style={StyleSheet.absoluteFill} />}
      <Symbol name={icon} color={on ? '#000000' : '#FFFFFF'} weight="semibold" />
    </Pressable>
  );
}

/** Buttons that stay at the bottom of a page. */
export function BottomBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: Math.max(insets.bottom, space.md) }}>
      <View style={{ flexDirection: 'row', gap: space.sm + 4, width: '100%', maxWidth: 560, alignSelf: 'center' }}>{children}</View>
    </View>
  );
}

/** A frosted sheet over the camera. */
export function CameraSheet({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const slide = useAnimatedValue(0);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((still) => {
      if (!live) return;
      Animated.timing(slide, { toValue: 1, duration: still ? 1 : 280, easing: Easing.bezier(0.2, 0, 0, 1), useNativeDriver: true }).start();
    });
    return () => { live = false; };
  }, [slide]);
  return (
    <View style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0, 0, 0, 0.18)', opacity: slide }]} />
      <Animated.View
        style={[styles.sheet, { opacity: slide, transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [320, 0] }) }] }]}
      >
        {/* Muted text sits here over a live camera, so the sheet is nearly solid. See DESIGN.md. */}
        <GlassView kind="sheet" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.dark ? 'rgba(28, 28, 30, 0.8)' : 'rgba(250, 250, 252, 0.75)' }]} />
        <View style={{ padding: space.lg, paddingBottom: Math.max(insets.bottom, space.lg) }}>{children}</View>
      </Animated.View>
    </View>
  );
}

function useSize(): [{ width: number; height: number }, (e: LayoutChangeEvent) => void] {
  const [size, setSize] = useState({ width: 0, height: 0 });
  return [size, (e) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
  }];
}

type PlanProps = Omit<PlanOptions, 'width' | 'height' | 'colors'> & {
  home: Home;
  style?: StyleProp<ViewStyle>;
  label: string;
  /** `reach` is about half a fingertip, in meters. */
  onTap?: (point: Point, reach: number) => void;
  actions?: { name: string; label: string }[];
  onAction?: (name: string) => void;
};

/** The floor plan, drawn to fill its box. */
export function Plan({ home, style, label, onTap, actions, onAction, ...options }: PlanProps) {
  const theme = useTheme();
  const [size, onLayout] = useSize();
  const plan = size.width > 0 ? drawPlan(home, { ...options, ...size, colors: theme.plan }) : null;
  const shapes = useMemo(() => JSON.stringify(plan?.shapes ?? []), [plan]);
  return (
    <Pressable
      accessible accessibilityRole="image" accessibilityLabel={label}
      accessibilityActions={actions} onAccessibilityAction={(e) => onAction?.(e.nativeEvent.actionName)}
      disabled={!onTap} onLayout={onLayout} style={style}
      onPress={(e) => plan && onTap?.(plan.toHome({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }), 22 / plan.scale)}
    >
      <DrawingView shapes={shapes} style={StyleSheet.absoluteFill} pointerEvents="none" />
    </Pressable>
  );
}

type ModelProps = {
  home: Home;
  style?: StyleProp<ViewStyle>;
  label: string;
  /** A picture that can't be turned. */
  still?: boolean;
  /** The plain paper look, for small live pictures while scanning. */
  plain?: boolean;
  cut?: boolean;
  line?: Spot[];
  /** Walls to color. */
  picked?: string[];
  /** The home before a design removed walls. */
  before?: Home;
  onPick?: (spot: Picked) => void;
};

/** The dollhouse. */
export function Model({ home, style, label, still, plain, cut, line, picked, before, onPick }: ModelProps) {
  const theme = useTheme();
  const model = useRef<ModelRef>(null);
  const solids = useMemo(() => {
    const all = homeSolids(home, { real: !plain, before });
    return JSON.stringify(cut ? cutOff(home, all) : all);
  }, [home, before, cut, plain]);
  const points = useMemo(() => JSON.stringify((line ?? []).map((p) => [p.x, p.y, p.z])), [line]);
  const buttons = [
    { label: 'Zoom in', icon: 'plus.magnifyingglass', by: 1.5 },
    { label: 'Zoom out', icon: 'minus.magnifyingglass', by: 1 / 1.5 },
    { label: 'Show everything', icon: 'arrow.up.left.and.down.right.magnifyingglass', by: 0 },
  ];
  return (
    <View style={[style, !still && { borderRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden' }]}>
      <ModelView
        ref={model} accessible accessibilityRole="image" accessibilityLabel={label} style={StyleSheet.absoluteFill}
        solids={solids} line={points} still={!!still} real={!plain} picked={picked ?? none} onPick={(e) => onPick?.(e.nativeEvent)}
      />
      {!still && (
        <View style={{ position: 'absolute', right: space.sm, bottom: space.sm, borderRadius: radius.full, overflow: 'hidden' }}>
          <GlassView style={StyleSheet.absoluteFill} />
          {buttons.map((b) => (
            <Pressable
              key={b.label} accessibilityRole="button" accessibilityLabel={b.label} onPress={() => void model.current?.zoom(b.by)}
              style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? theme.fill : undefined })}
            >
              <Symbol name={b.icon} size={18} color={theme.text} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}
const none: string[] = [];

/** The white card behind a plan. */
export function PlanCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <View style={[{ backgroundColor: theme.container, borderRadius: radius.lg, borderCurve: 'continuous', boxShadow: theme.shadow }, style]}>{children}</View>
  );
}

export const mono: TextStyle = { fontVariant: ['tabular-nums'] };

const styles = StyleSheet.create({
  row: { minHeight: 52, paddingHorizontal: space.md, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  primary: {
    minHeight: 52, paddingHorizontal: 20, paddingVertical: space.sm, borderRadius: radius.full, flexDirection: 'row', gap: space.xs,
    alignItems: 'center', justifyContent: 'center',
    boxShadow: '0 6px 16px rgba(0, 102, 204, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.35)',
  },
  secondary: {
    minHeight: 44, paddingHorizontal: 18, paddingVertical: space.sm, borderRadius: radius.full, flexDirection: 'row', gap: space.xs,
    alignItems: 'center', justifyContent: 'center',
  },
  round: { width: 48, height: 48, borderRadius: 24, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  sheet: {
    width: '100%', maxWidth: 560, alignSelf: 'center', overflow: 'hidden', borderCurve: 'continuous',
    borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
  },
});
