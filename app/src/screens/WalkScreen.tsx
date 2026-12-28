import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassView, HomeScannerView, native, type ScanEvent, type ScannerRef } from '../../modules/home-scanner';
import { fakeScanner } from '../dev/fakeScanner';
import { buildHome } from '../home/build.ts';
import { coach, nextDoor } from '../home/coach.ts';
import { Recorder, version } from '../home/recording.ts';
import { newRoom } from '../home/rooms.ts';
import { WalkSession, type LiveScan } from '../home/session.ts';
import { changeSpace, dropIfEmpty, getSpace, joinRooms, newId, useSettings, useSpace } from '../store';
import { CameraButton, PrimaryButton, SecondaryButton, Text } from '../ui/parts';
import { camera, space as gap } from '../ui/theme.ts';
import type { Props } from './routes';
import { Arrow, Bubble, FinishButton, LiveViews, scanStyles as styles } from './ScanViews';
import { plural } from './words';

type Step = 'starting' | 'locating' | 'scanning' | 'resting' | 'finishing' | 'error';

/** Whole house: the person only walks. One long scan is cut into rooms when it ends. See src/home/walk.ts and split.ts. */
export function WalkScreen({ navigation, route }: Props<'Walk'>) {
  const { space: id } = route.params;
  const space = useSpace(id);
  const { units } = useSettings();
  const insets = useSafeAreaInsets();
  const [step, showStep] = useState<Step>('starting');
  const [live, setLive] = useState<LiveScan | null>(null);
  /** New rooms in the scan that is running. */
  const [soFar, setSoFar] = useState(0);
  /** Finding the way back, or saving, takes long. */
  const [slow, setSlow] = useState(false);
  const [news, setNews] = useState<string | null>(null);
  const [trouble, setTrouble] = useState('');
  const [light, setLight] = useState(false);
  const real = useRef<ScannerRef>(null);
  const fake = useRef<ScannerRef | null>(null);
  /** What the walk needs between updates. The screen is drawn from the state above. */
  const now = useRef({
    step: 'starting' as Step, walk: new WalkSession(), recorder: null as Recorder | null,
    /** Scans that have ended and aren't saved yet. */
    saving: new Set<string>(), failures: 0,
    /** The person asked to stop with the X. Then nothing may hold them here. */
    leaving: false, left: false,
  }).current;

  const setStep = useCallback((next: Step) => { now.step = next; showStep(next); }, [now]);
  const fail = useCallback((error: unknown) => {
    setTrouble(error instanceof Error ? error.message : String(error));
    setStep('error');
  }, [setStep]);

  // Both are set below. The scanner's callbacks need them, and they need the scanner.
  const onLive = useRef<(live: LiveScan) => void>(() => {});
  const onEvent = useRef<(event: ScanEvent) => void>(() => {});
  const scanner = useCallback(() => {
    if (native.deviceInfo().supported || !__DEV__) return real.current;
    return (fake.current ??= fakeScanner((e) => onEvent.current(e), (l) => onLive.current(l), true));
  }, []);

  const begin = useCallback(() => {
    if (!now.recorder) {
      const name = `${id}--${newId()}`;
      now.recorder = new Recorder((text) => native.record(name, text));
      now.recorder.add({ kind: 'start', version, build: native.deviceInfo().build, space: getSpace(id)! });
    }
    const scan = `scan-${newId()}`;
    now.walk.begin(scan);
    now.recorder.add({ kind: 'begin', scan });
    return scan;
  }, [id, now]);
  const start = useCallback(async () => {
    setLive(null);
    setStep('starting');
    try {
      await scanner()?.startRoom(id, begin(), (getSpace(id)?.rooms.length ?? 0) > 0);
    } catch (error) {
      fail(error);
    }
  }, [begin, fail, id, scanner, setStep]);

  const leave = useCallback(async () => {
    // A room may still be saved while we leave, and must not send us back twice.
    if (now.left) return;
    now.left = true;
    // Never wait long for the camera.
    await Promise.race([scanner()?.close().catch(() => {}), new Promise((go) => setTimeout(go, 1500))]);
    if (getSpace(id)?.rooms.length) {
      changeSpace(id, (s) => ({ ...s, done: true }));
      void joinRooms(id);
      navigation.popTo('Home', { space: id });
    } else {
      navigation.goBack();
      dropIfEmpty(id);
    }
  }, [id, navigation, now, scanner]);

  const giveUp = useCallback((error: unknown) => (now.leaving ? void leave() : fail(error)), [fail, leave, now]);

  /** Called whenever a room has been saved or given up. */
  const settled = useCallback(() => {
    if (now.step !== 'finishing' || now.saving.size > 0) return;
    if (getSpace(id)?.rooms.length) void leave();
    else giveUp('No room was seen yet. Point the phone at the walls and walk around slowly.');
  }, [giveUp, id, leave, now]);

  onEvent.current = (event) => {
    now.recorder?.add({ kind: 'event', event });
    if (event.type === 'started') return setStep(now.step === 'finishing' ? 'finishing' : 'scanning');
    if (event.type === 'locating') return setStep('locating');
    if (event.type === 'saving') return void now.saving.add(now.walk.scan);
    const ended = event.type === 'saved' ? event.scan.id : event.scan;
    if (ended) now.saving.delete(ended);
    // The scan stopped by itself, for example because it was too large or the app was in the background.
    if (ended === now.walk.scan && now.step === 'scanning') setStep('resting');
    if (event.type === 'error') {
      // One scan that couldn't be made doesn't end the walk.
      if (!ended || ++now.failures > 2) return giveUp(event.message);
    } else {
      now.failures = event.warning ? now.failures + 1 : 0;
      const before = getSpace(id)?.rooms.length ?? 0;
      changeSpace(id, (s) => now.walk.add(s, event.scan));
      const added = (getSpace(id)?.rooms.length ?? 0) - before;
      native.note(`Scan ${event.scan.id}: ${event.scan.walls.length} walls, ${before} rooms before, ${before + added} after`);
      if (added > 0) setNews(`${plural(added, 'room')} saved!`);
      if (now.failures > 2) return giveUp(event.warning ?? '');
    }
    settled();
  };

  onLive.current = (next) => {
    now.recorder?.live(next);
    setLive(next);
    if (next.lost !== undefined) {
      // The scan ended by itself, so begin the next one at once.
      if (now.step === 'scanning') setStep('resting');
      if (now.step === 'resting' && now.saving.size === 0) void start();
      return;
    }
    if (now.step !== 'scanning') return;
    const stop = now.walk.update(next);
    const rooms = now.walk.count(getSpace(id), next.scan);
    if (rooms !== undefined) setSoFar(rooms);
    if (!stop) return;
    native.note(`Scan ${now.walk.scan} stops: ${stop}`);
    now.saving.add(now.walk.scan);
    setSoFar(0);
    scanner()?.nextRoom(begin()).catch(fail);
  };

  const done = () => {
    now.recorder?.add({ kind: 'done' });
    const scanning = now.step === 'scanning';
    setStep('finishing');
    if (!scanning) return settled();
    now.saving.add(now.walk.scan);
    scanner()?.finishRoom().catch(giveUp);
  };
  const close = () => {
    if (step === 'finishing') {
      return Alert.alert('Leave now?', 'The last part of this scan may be lost.', [{ text: 'Wait', style: 'cancel' }, { text: 'Leave', style: 'destructive', onPress: () => void leave() }]);
    }
    if (step === 'error' || step === 'starting' || step === 'locating' || (!count && !current?.walls.length)) return void leave();
    Alert.alert('Stop scanning?', 'Your rooms will be saved.', [{ text: 'Keep going', style: 'cancel' }, { text: 'Stop', onPress: () => { now.leaving = true; done(); } }]);
  };

  // The camera view needs one moment on screen before it can start.
  useEffect(() => {
    const wait = setTimeout(start, 300);
    return () => {
      clearTimeout(wait);
      now.recorder?.flush();
      void scanner()?.close();
    };
  }, [now, scanner, start]);

  useEffect(() => {
    if (!news) return;
    const wait = setTimeout(() => setNews(null), 2500);
    return () => clearTimeout(wait);
  }, [news]);

  useEffect(() => {
    setSlow(false);
    if (step !== 'locating' && step !== 'finishing') return;
    const wait = setTimeout(() => setSlow(true), 12000);
    return () => clearTimeout(wait);
  }, [step]);

  const current = step === 'scanning' ? live?.scan : undefined;
  const plan = useMemo(
    () => buildHome({ rooms: [...(space?.rooms ?? []), ...(current ? [{ ...newRoom('', current), id: 'current', tidy: false }] : [])] }),
    [space?.rooms, current],
  );
  const model = useMemo(() => (current ? buildHome({ rooms: [{ ...newRoom('', current), tidy: false }] }) : null), [current]);

  // Once all is seen, the arrow points to a door that hasn't been used yet.
  const rooms = space?.rooms ?? [];
  const count = rooms.length + (current ? soFar : 0);
  const seen = !!live?.covered || live?.aim?.kind === 'stuck';
  const door = current && seen && live?.at && live.facing !== undefined ? nextDoor(current, rooms, live.at, live.facing, now.walk.path) : undefined;
  const aim = door ?? (step === 'scanning' ? live?.aim : undefined);
  const walkOn = 'All seen! Walk to the next room.';
  const message =
    step === 'starting' ? 'Starting the camera'
    : step === 'locating' ? (slow ? 'Still looking. Move slowly and point at furniture.' : `Start in a scanned room, like “${space?.rooms[0]?.name}”`)
    : step === 'finishing' ? 'Putting your home together'
    : step === 'resting' ? 'One moment'
    : news ?? coach(live && { ...live, aim }, walkOn, walkOn);

  if (!space) return null;
  const waiting = step === 'starting' || step === 'locating' || step === 'finishing' || step === 'resting';

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <HomeScannerView ref={real} wholeHouse light={light} style={StyleSheet.absoluteFill} onScanEvent={(e) => onEvent.current(e.nativeEvent)} onLive={(e) => onLive.current(e.nativeEvent)} />

      <View style={[styles.top, { top: insets.top + gap.sm }]} pointerEvents="box-none">
        <CameraButton icon="xmark" label="Stop scanning" onPress={close} disabled={step === 'finishing' && !slow} />
        <View style={styles.pill}>
          <GlassView kind="camera" style={StyleSheet.absoluteFill} />
          <Text look="small" style={{ color: camera.text, fontWeight: '600' }}>{count ? plural(count, 'room') : 'Whole house'}</Text>
        </View>
        <CameraButton icon={light ? 'flashlight.on.fill' : 'flashlight.off.fill'} label="Light" on={light} onPress={() => setLight(!light)} />
      </View>

      {step !== 'error' && <Bubble message={message} live={step === 'scanning' && !news ? live : null} busy={waiting} done={!!news} />}

      {step === 'scanning' && !news && <Arrow aim={aim} />}

      {step === 'error' && (
        <View style={styles.error}>
          <GlassView kind="camera" style={StyleSheet.absoluteFill} />
          <Text look="section" style={{ color: camera.text }}>{count ? 'Scanning stopped' : 'Nothing saved yet'}</Text>
          <Text style={{ color: camera.text }}>{trouble}</Text>
          <PrimaryButton label="Try again" onPress={() => { now.failures = 0; void start(); }} />
          <SecondaryButton label={rooms.length ? `Finish with ${plural(rooms.length, 'room')}` : 'Leave'} onPress={() => void leave()} />
        </View>
      )}

      <View style={[styles.bottom, { paddingBottom: insets.bottom + gap.sm }]} pointerEvents="box-none">
        <LiveViews plan={plan} model={model} units={units} name={space.name} title={count ? plural(count, 'room') : 'Your plan'} />
        <View style={{ alignItems: 'center' }}>
          <FinishButton label="I’m done" onPress={done} disabled={step !== 'scanning' && step !== 'resting'} busy={waiting} covered={seen} />
        </View>
      </View>
    </View>
  );
}
