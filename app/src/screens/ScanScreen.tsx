import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassView, HomeScannerView, native, type ScanEvent, type ScannerRef } from '../../modules/home-scanner';
import { fakeScanner } from '../dev/fakeScanner';
import { buildHome } from '../home/build.ts';
import { coach, type Live } from '../home/coach.ts';
import { findDouble } from '../home/overlap.ts';
import { Recorder, version } from '../home/recording.ts';
import { addRoom, firstName, mergeDouble, newRoom, removeRoom } from '../home/rooms.ts';
import type { RoomScan } from '../home/types.ts';
import { changeSpace, dropIfEmpty, getSpace, homeOf, joinRooms, newId, useSettings, useSpace } from '../store';
import { CameraButton, PrimaryButton, SecondaryButton, Text } from '../ui/parts';
import { camera, space as gap } from '../ui/theme.ts';
import type { Props } from './routes';
import { RoomSavedSheet } from './RoomSavedSheet';
import { Arrow, Bubble, FinishButton, LiveViews, scanStyles as styles } from './ScanViews';
import { ScannedTwiceSheet, type TwiceChoice } from './ScannedTwiceSheet';
import { plural } from './words';

type Step =
  | { at: 'starting' | 'locating' | 'scanning' | 'saving' }
  | { at: 'saved'; room: string; warning?: string }
  | { at: 'twice'; room: string; old: string; warning?: string }
  | { at: 'error'; message: string };

export function ScanScreen({ navigation, route }: Props<'Scan'>) {
  const { space: id, rescan } = route.params;
  const space = useSpace(id);
  const { units } = useSettings();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>({ at: 'starting' });
  const [live, setLive] = useState<(Live & { scan?: RoomScan }) | null>(null);
  const again = useRef(rescan);
  const [light, setLight] = useState(false);
  const real = useRef<ScannerRef>(null);
  const fake = useRef<ScannerRef | null>(null);
  const recorder = useRef<Recorder | null>(null);

  const onLive = useCallback((next: Live & { scan?: RoomScan }) => {
    // Between rooms there is nothing to keep.
    if (next.scan) recorder.current?.live(next);
    setLive(next);
  }, []);
  const onEvent = useCallback((event: ScanEvent) => {
    recorder.current?.add({ kind: 'event', event });
    if (event.type === 'error') return setStep({ at: 'error', message: event.message });
    if (event.type !== 'saved') return setStep({ at: event.type === 'started' ? 'scanning' : event.type });

    const { scan, warning } = event;
    const before = getSpace(id);
    if (!before) return;
    // Add the room first, so nothing is lost if the app closes while a question is open.
    const double = findDouble(scan, before.rooms)?.id ?? again.current;
    again.current = undefined;
    changeSpace(id, (s) => addRoom(s, newRoom(firstName(s, scan.label), scan)));
    if (double) return setStep({ at: 'twice', room: scan.id, old: double, warning });
    setStep({ at: 'saved', room: scan.id, warning });
    void joinRooms(id);
  }, [id]);

  const scanner = useCallback(() => {
    if (native.deviceInfo().supported || !__DEV__) return real.current;
    return (fake.current ??= fakeScanner(onEvent, onLive));
  }, [onEvent, onLive]);

  const start = useCallback(async () => {
    setLive(null);
    setStep({ at: 'starting' });
    if (!recorder.current) {
      const name = `${id}--${newId()}`;
      recorder.current = new Recorder((text) => native.record(name, text));
      recorder.current.add({ kind: 'start', version, build: native.deviceInfo().build, space: getSpace(id)!, mode: 'room' });
    }
    const scan = `scan-${newId()}`;
    recorder.current.add({ kind: 'begin', scan });
    try {
      await scanner()?.startRoom(id, scan, (getSpace(id)?.rooms.length ?? 0) > 0);
    } catch (error) {
      setStep({ at: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  }, [id, scanner]);

  // The camera view needs one moment on screen before it can start.
  useEffect(() => {
    const wait = setTimeout(start, 300);
    return () => {
      clearTimeout(wait);
      recorder.current?.flush();
      void scanner()?.close();
    };
  }, [scanner, start]);

  const current = live?.scan;
  const plan = useMemo(() => {
    const scanning = step.at === 'scanning' || step.at === 'saving';
    return buildHome({ rooms: [...(space?.rooms ?? []), ...(scanning && current ? [{ ...newRoom('', current), id: 'current', tidy: false }] : [])] });
  }, [space?.rooms, current, step.at]);
  const roomModel = useMemo(() => (current ? buildHome({ rooms: [{ ...newRoom('', current), tidy: false }] }) : null), [current]);

  const locate = space?.rooms[space.rooms.length - 1]?.name ?? 'a room you scanned';

  if (!space) return null;
  const count = space.rooms.length;
  const busy = step.at === 'starting' || step.at === 'saving' || step.at === 'locating';
  const last = space.rooms[count - 1];

  const leave = async (finish: boolean) => {
    // Leaving with the question open keeps both scans as versions of one room, so nothing is lost or doubled.
    settle('both');
    await scanner()?.close().catch(() => {});
    if (finish) {
      // A scan of one room is called after that room, unless the person named it.
      changeSpace(id, (s) => ({ ...s, done: true, name: s.kind === 'room' && s.rooms.length === 1 && /^Room( \d+)?$/.test(s.name) ? s.rooms[0].name : s.name }));
      navigation.popTo('Home', { space: id });
    } else {
      navigation.goBack();
      dropIfEmpty(id);
    }
  };
  const close = () => {
    if (step.at !== 'scanning') return void leave(false);
    Alert.alert('Stop scanning?', count ? 'This room won’t be saved. The rooms you finished are safe.' : 'This room won’t be saved.', [
      { text: 'Keep scanning', style: 'cancel' },
      { text: 'Stop', style: 'destructive', onPress: () => void leave(false) },
    ]);
  };
  const undo = () =>
    Alert.alert(`Remove ${last.name}?`, 'The last room you saved will be taken out of this space.', [
      { text: 'Cancel', style: 'cancel' },
      { text: `Remove ${last.name}`, style: 'destructive', onPress: () => { changeSpace(id, (s) => removeRoom(s, last.id)); void joinRooms(id); } },
    ]);
  const finish = () => {
    recorder.current?.add({ kind: 'done' });
    return scanner()?.finishRoom().catch((error: Error) => setStep({ at: 'error', message: error.message }));
  };

  const settle = (choice: TwiceChoice) => {
    if (step.at !== 'twice') return;
    const { room, old, warning } = step;
    if (choice !== 'different') changeSpace(id, (s) => mergeDouble(s, room, old, choice === 'replace' ? 'new' : 'old'));
    void joinRooms(id);
    return { at: 'saved', room: choice === 'different' ? room : old, warning } as const;
  };

  const message =
    step.at === 'starting' ? 'Starting the camera'
    : step.at === 'locating' ? `Point at ${locate} so HomeOS can find its place`
    : step.at === 'saving' ? 'Saving this room. Keep the app open.'
    : coach(live);
  const covered = !!live?.covered || live?.aim?.kind === 'stuck';
  const name = firstName(space, current?.label);

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <HomeScannerView ref={real} light={light} style={StyleSheet.absoluteFill} onScanEvent={(e) => onEvent(e.nativeEvent)} onLive={(e) => onLive(e.nativeEvent)} />

      <View style={[styles.top, { top: insets.top + gap.sm }]} pointerEvents="box-none">
        <CameraButton icon="xmark" label="Stop scanning" onPress={close} disabled={step.at === 'saving'} />
        <View style={[styles.pill, (step.at === 'saved' || step.at === 'twice') && { opacity: 0 }]}>
          <GlassView kind="camera" style={StyleSheet.absoluteFill} />
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: step.at === 'scanning' ? '#FF453A' : camera.track }} />
          <Text look="small" numberOfLines={1} style={{ color: camera.text, fontWeight: '600' }}>
            {name.startsWith('Room ') ? name : `${name} · Room ${count + 1}`}
          </Text>
        </View>
        <CameraButton icon={light ? 'flashlight.on.fill' : 'flashlight.off.fill'} label="Light" on={light} onPress={() => setLight(!light)} />
      </View>

      {step.at !== 'error' && step.at !== 'saved' && step.at !== 'twice' && (
        <Bubble message={message} live={step.at === 'scanning' ? live : null} busy={step.at !== 'scanning'} />
      )}

      {step.at === 'scanning' && <Arrow aim={live?.aim} />}

      {step.at === 'error' && (
        <View style={styles.error}>
          <GlassView kind="camera" style={StyleSheet.absoluteFill} />
          <Text look="section" style={{ color: camera.text }}>This room wasn’t saved</Text>
          <Text style={{ color: camera.text }}>{step.message}</Text>
          <PrimaryButton label="Try again" onPress={start} />
          <SecondaryButton label={count > 0 ? 'Finish home' : 'Leave'} onPress={() => void leave(count > 0)} />
        </View>
      )}

      <View style={[styles.bottom, { paddingBottom: insets.bottom + gap.sm }]} pointerEvents="box-none">
        <LiveViews
          plan={plan} model={step.at === 'scanning' ? roomModel : null} units={units} name={space.name}
          title={count ? `${space.name} · ${plural(count, 'room')}` : space.name}
        />
        <View style={styles.buttons}>
          <View style={{ width: 64 }} />
          <FinishButton label="Finish room" onPress={finish} disabled={step.at !== 'scanning'} busy={busy} covered={covered} />
          <View style={{ width: 64, alignItems: 'center' }}>
            {count > 0 && <CameraButton icon="arrow.uturn.backward" label={`Undo ${last.name}`} disabled={busy} onPress={undo} />}
          </View>
        </View>
      </View>

      {step.at === 'saved' && space.rooms.some((r) => r.id === step.room) && (
        <RoomSavedSheet
          space={space} home={homeOf(space)} roomId={step.room} warning={step.warning} units={units}
          onReview={() => navigation.navigate('Room', { space: id, room: step.room })} onNext={start} onFinish={() => void leave(true)}
        />
      )}
      {step.at === 'twice' && (
        <ScannedTwiceSheet
          space={space} newId={step.room} oldId={step.old} units={units}
          onChoose={(choice) => { const next = settle(choice); if (next) setStep(next); }}
          onKeepScanning={(choice) => { settle(choice); void start(); }}
        />
      )}
    </View>
  );
}
