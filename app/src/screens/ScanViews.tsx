import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DrawingView, GlassView } from '../../modules/home-scanner';
import type { Aim, Live } from '../home/coach.ts';
import type { Home } from '../home/types.ts';
import type { Units } from '../home/units.ts';
import { Model, Plan, Symbol, Text } from '../ui/parts';
import { camera, primary, radius, space as gap, useTheme } from '../ui/theme.ts';

/* Shared by the one-room and whole-house scan screens. */

/** The one thing to do now, with how much of the room has been seen. */
export function Bubble({ message, live, busy, done }: { message: string; live: Live | null; busy?: boolean; done?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[scanStyles.coach, { top: insets.top + gap.sm + 60 }]} pointerEvents="none" accessible accessibilityLiveRegion="polite"
      accessibilityLabel={live ? `${message}. ${Math.round(live.share * 100)} percent covered.` : message}
    >
      <GlassView kind="camera" style={StyleSheet.absoluteFill} />
      {busy ? <ActivityIndicator color={camera.text} /> : <Ring share={done ? 1 : live?.share ?? 0} covered={!!done || !!live?.covered} />}
      <Text look="title" style={{ color: camera.text, flexShrink: 1 }}>{message}</Text>
    </View>
  );
}

/**
 * Follow the arrow, like taking a panorama. The arrow slides along the line as the phone turns,
 * and reaches the ring in the middle when the phone points the right way. The bubble says the same in words.
 */
export function Arrow({ aim }: { aim?: Aim }) {
  const side = useRef(new Animated.Value(0)).current;
  const shown = aim && aim.kind !== 'wall' && aim.kind !== 'stuck' ? aim : undefined;
  const level = shown?.kind === 'tilt' || shown?.kind === 'walk' || (shown?.kind === 'door' && Math.abs(shown.turn) <= 25);
  const x = !shown || level ? 0 : Math.sign(shown.turn) * Math.min(1, 0.35 + Math.abs(shown.turn) / 140) * reach;
  useEffect(() => {
    // As long as the time between two updates, so the arrow glides.
    const slide = Animated.timing(side, { toValue: x, duration: 350, useNativeDriver: true });
    slide.start();
    return () => slide.stop();
  }, [side, x]);
  if (!shown) return null;
  const icon = shown.kind === 'tilt' ? (shown.tilt > 0 ? 'arrow.up' : 'arrow.down') : level ? 'arrow.up' : shown.turn > 0 ? 'arrow.right' : 'arrow.left';
  return (
    <View style={scanStyles.guide} pointerEvents="none" accessibilityElementsHidden>
      <View style={scanStyles.line} />
      <View style={scanStyles.ring} />
      <Animated.View style={[scanStyles.arrow, { transform: [{ translateX: side }] }]}>
        <Symbol name={icon} size={30} weight="semibold" color={camera.text} />
      </Animated.View>
    </View>
  );
}
const reach = 116;

/** The room in 3D on the left, and the plan so far on the right. Tap the plan to enlarge it. */
export function LiveViews({ plan, model, units, name, title }: { plan: Home; model: Home | null; units: Units; name: string; title: string }) {
  const theme = useTheme();
  const window = useWindowDimensions();
  const [large, setLarge] = useState(false);
  const width = large ? Math.min(window.width - 24, 366) : 158;
  return (
    <View style={scanStyles.views} pointerEvents="box-none">
      <View style={{ flex: 1 }} pointerEvents="none">
        {!large && model && <Model still plain home={model} label="3D model of this room so far" style={{ width: 150, height: 130 }} />}
      </View>
      {plan.rooms.length > 0 && (
        <Pressable
          accessibilityRole="button" accessibilityLabel={large ? 'Make the plan smaller' : 'Enlarge the plan'} onPress={() => setLarge(!large)}
          style={[scanStyles.plan, { width, backgroundColor: theme.container }]}
        >
          <Text look="label" numberOfLines={1} style={{ fontWeight: '600' }}>{title}</Text>
          <View pointerEvents="none">
            <Plan home={plan} units={units} current="current" names={large} label={`Floor plan of ${name} so far`} style={{ height: width * 0.76 }} />
          </View>
        </Pressable>
      )}
    </View>
  );
}

export function FinishButton({ label, onPress, disabled, busy, covered }: { label: string; onPress: () => void; disabled: boolean; busy: boolean; covered: boolean }) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ alignItems: 'center', gap: 6, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 })}
    >
      <View style={[scanStyles.finish, covered && { borderColor: camera.green }]}>
        {busy ? <ActivityIndicator color="#000000" /> : <Symbol name="checkmark" size={26} weight="semibold" color="#000000" />}
      </View>
      <View style={scanStyles.word}>
        <GlassView kind="camera" style={StyleSheet.absoluteFill} />
        <Text look="label" style={{ color: camera.text, fontWeight: '600' }}>{label}</Text>
      </View>
    </Pressable>
  );
}

/** How much of the room has been seen. Green and a tick when it's all covered. */
function Ring({ share, covered }: { share: number; covered: boolean }) {
  const color = covered ? camera.green : camera.blue;
  const top = -Math.PI / 2;
  const arc = (part: number, stroke: string) => ({ t: 'arc', x: 16, y: 16, r: 13, from: top, to: top + part * 2 * Math.PI, stroke, w: 4 });
  // It only looks full once the room is covered.
  const shapes = [arc(1, '#FFFFFF4D'), arc(covered ? 1 : Math.min(share, 0.97), color)];
  return (
    <View style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
      <DrawingView shapes={JSON.stringify(shapes)} style={StyleSheet.absoluteFill} />
      {covered && <Symbol name="checkmark" size={12} weight="semibold" color={camera.green} />}
    </View>
  );
}

export const scanStyles = StyleSheet.create({
  top: { position: 'absolute', left: gap.md, right: gap.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: gap.sm },
  pill: { flexDirection: 'row', alignItems: 'center', gap: gap.sm, minHeight: 36, paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.full, overflow: 'hidden', flexShrink: 1 },
  coach: { position: 'absolute', alignSelf: 'center', maxWidth: 420, marginHorizontal: gap.md, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingLeft: 12, paddingRight: 20, borderRadius: radius.xl, overflow: 'hidden' },
  guide: { position: 'absolute', top: '44%', alignSelf: 'center', width: reach * 2 + 64, height: 72, alignItems: 'center', justifyContent: 'center' },
  line: { position: 'absolute', left: 0, right: 0, height: 4, borderRadius: 2, backgroundColor: camera.text, boxShadow: '0 0 4px rgba(0, 0, 0, 0.6)' },
  ring: { position: 'absolute', width: 72, height: 72, borderRadius: 36, borderWidth: 4, borderColor: camera.text, boxShadow: '0 0 4px rgba(0, 0, 0, 0.6)' },
  arrow: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: primary.fill },
  error: { position: 'absolute', alignSelf: 'center', top: '30%', width: '88%', maxWidth: 420, padding: gap.lg, gap: gap.md, borderRadius: radius.xl, overflow: 'hidden' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: gap.md },
  views: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 12 },
  plan: { borderRadius: radius.lg, borderCurve: 'continuous', padding: gap.sm, gap: gap.xs, boxShadow: '0 4px 16px rgba(0, 0, 0, 0.25)' },
  buttons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: gap.lg },
  finish: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#FFFFFF', borderWidth: 4, borderColor: 'rgba(0, 0, 0, 0.12)', alignItems: 'center', justifyContent: 'center' },
  word: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.full, overflow: 'hidden' },
});
