import React, {memo, useCallback, useEffect, useRef, useState} from 'react';
import {
  AppState,
  BackHandler,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useFocusEffect, useIsFocused, useNavigation} from '@react-navigation/native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {useSharedValue as useUIValue} from 'react-native-reanimated';
import {useSharedValue} from 'react-native-worklets-core';
import DeviceInfo from 'react-native-device-info';
import Orientation from 'react-native-orientation-locker';
import Ionicons from 'react-native-vector-icons/Ionicons';
import LinearGradient from 'react-native-linear-gradient';
import CityScene, {type GameHud} from '../../Games/OpenCity/CityScene';
import GameControls from '../../Games/OpenCity/GameControls';
import CityLoading from '../../Games/OpenCity/CityLoading';
import {FullCityMap, Minimap} from '../../Games/OpenCity/CityMap';
import {useGameAudio, type AudioCue, type CueEvent} from '../../Games/OpenCity/audio';
import city from '../../Games/OpenCity/waterfront.json';
import {
  initialProgress,
  readProgress,
  recordDelivery,
  saveProgress,
  type Progress,
} from '../../Games/OpenCity/progress';
import {DELIVERY_REWARD, DELIVERY_SECONDS} from '../../Games/OpenCity/simulation';
import {WEAPONS, weaponInfo, type StreetAction, type Weapon} from '../../Games/OpenCity/streetLife';

const GameScene = memo(CityScene);
const MINT = '#8ce9e3';
const INK = '#221425';
const WHITE = '#fff5fb';
const PINK = '#ff9ecb';
const WEAPON_ICON = {fists: 'hand-left', pulse: 'flash', scatter: 'apps'};

type Overlay = 'pause' | 'result' | 'map' | null;
type Result = {attempt: number; completed: boolean; time: number; paid: boolean};

function Action({title, icon, onPress, secondary = false}: {
  title: string;
  icon: string;
  onPress: () => void;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({pressed}) => [
        styles.action,
        secondary && styles.secondary,
        pressed && styles.dimmed,
      ]}>
      <Ionicons name={icon} size={18} color={secondary ? PINK : INK} />
      <Text style={[styles.actionText, secondary && styles.secondaryText]}>{title}</Text>
    </Pressable>
  );
}

function HudButton({icon, label, onPress, marked = false, caption}: {
  icon: string;
  label: string;
  onPress: () => void;
  marked?: boolean;
  caption?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({pressed}) => [styles.iconButton, caption && styles.captionButton, marked && styles.selectedControl,
        pressed && styles.dimmed]}>
      <Ionicons name={icon} size={22} color={marked ? INK : WHITE} />
      {caption && <Text style={[styles.buttonCaption, marked && styles.darkCaption]}>{caption}</Text>}
    </Pressable>
  );
}

function loadProgress() {
  try {
    return {progress: readProgress(), readable: true};
  } catch {
    return {progress: initialProgress, readable: false};
  }
}

export default function OpenCityGame() {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const [loaded] = useState(loadProgress);
  const [progress, setProgress] = useState(loaded.progress);
  const [saveError, setSaveError] = useState(!loaded.readable);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [hud, setHud] = useState<GameHud | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [loadFailed, setLoadFailed] = useState(false);
  const [assetsLoaded, setAssetsLoaded] = useState(0);
  const [introDone, setIntroDone] = useState(false);
  const [running, setRunning] = useState(false);
  const [weapon, setWeapon] = useState<Weapon>('fists');
  const [sceneKey, setSceneKey] = useState(0);
  const [cue, setCue] = useState<CueEvent | null>(null);
  const cueId = useRef(0);
  const progressRef = useRef(loaded.progress);
  const lastHud = useRef<GameHud | null>(null);
  const handledAttempt = useRef(0);
  const checkpointRef = useRef({attempt: 0, index: 0});
  const focusedRef = useRef(false);
  const overlayRef = useRef<Overlay>(null);
  const actionId = useRef(0);

  const paused = useSharedValue(false);
  const interaction = useSharedValue(0);
  const attempt = useSharedValue(0);
  const engineLevel = useSharedValue(loaded.progress.engineLevel);
  const streetAction = useSharedValue<StreetAction>({id: 0, kind: 'jump', weapon: 'fists'});
  const equippedWeapon = useSharedValue<Weapon>('fists');
  const joystick = useUIValue({x: 0, y: 0});
  const gas = useUIValue(0);
  const brake = useUIValue(0);
  const steerLeft = useUIValue(0);
  const steerRight = useUIValue(0);
  const nitro = useUIValue(0);
  const orbit = useUIValue(0);
  const pitch = useUIValue(0);
  const autoRun = useUIValue(false);
  const finishIntro = useCallback(() => setIntroDone(true), []);
  const emitCue = useCallback((type: AudioCue) => {
    cueId.current += 1;
    setCue({type, id: cueId.current});
  }, []);

  const clearControls = useCallback(() => {
    joystick.value = {x: 0, y: 0};
    gas.value = 0;
    brake.value = 0;
    steerLeft.value = 0;
    steerRight.value = 0;
    nitro.value = 0;
    autoRun.value = false;
    setRunning(false);
  }, [joystick, gas, brake, steerLeft, steerRight, nitro, autoRun]);

  const showOverlay = useCallback((next: Overlay) => {
    overlayRef.current = next;
    paused.value = next !== null || AppState.currentState !== 'active';
    clearControls();
    setOverlay(next);
  }, [paused, clearControls]);

  useFocusEffect(useCallback(() => {
    focusedRef.current = true;
    paused.value = overlayRef.current !== null || AppState.currentState !== 'active';
    Orientation.lockToLandscape();
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!lastHud.current) {
        navigation.goBack();
        return true;
      }
      switch (overlayRef.current) {
        case 'pause':
        case 'map':
          showOverlay(null);
          break;
        case 'result':
          showOverlay(null);
          break;
        default:
          showOverlay('pause');
      }
      return true;
    });
    return () => {
      focusedRef.current = false;
      paused.value = true;
      clearControls();
      subscription.remove();
      if (DeviceInfo.isTablet()) {
        Orientation.unlockAllOrientations();
      } else {
        Orientation.lockToPortrait();
      }
    };
  }, [paused, clearControls, showOverlay, navigation]));

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      const foreground = state === 'active';
      setActive(foreground);
      paused.value = !foreground || !focusedRef.current || overlayRef.current !== null;
      if (!foreground) {
        clearControls();
      }
    });
    return () => sub.remove();
  }, [paused, clearControls]);

  const loadedScene = hud !== null;
  useEffect(() => {
    if (loadedScene || !active || !focused) {
      return;
    }
    const timer = setTimeout(() => setLoadFailed(true), 25_000);
    return () => clearTimeout(timer);
  }, [active, focused, loadedScene, sceneKey]);

  const commit = useCallback((next: Progress) => {
    if (!loaded.readable) {
      return false;
    }
    try {
      saveProgress(next);
      progressRef.current = next;
      engineLevel.value = next.engineLevel;
      setProgress(next);
      setSaveError(false);
      return true;
    } catch {
      setSaveError(true);
      return false;
    }
  }, [loaded.readable, engineLevel]);

  const onHud = useCallback((next: GameHud) => {
    if (!focusedRef.current || next.attempt < attempt.value) {
      return;
    }
    const previous = lastHud.current;
    if (!previous || previous.walking !== next.walking || previous.canInteract !== next.canInteract
      || previous.exitRequested !== next.exitRequested || previous.exitBlocked !== next.exitBlocked
      || previous.attempt !== next.attempt || previous.mission !== next.mission
      || previous.checkpoint !== next.checkpoint || Math.ceil(previous.remaining) !== Math.ceil(next.remaining)
      || previous.x !== next.x || previous.z !== next.z || previous.carX !== next.carX || previous.carZ !== next.carZ
      || previous.yaw !== next.yaw || previous.speed !== next.speed || previous.pace !== next.pace
      || previous.steps !== next.steps || previous.nitro !== next.nitro || previous.boosting !== next.boosting
      || previous.swimming !== next.swimming || previous.hit !== next.hit || previous.knockdown !== next.knockdown
      || previous.streetSoundId !== next.streetSoundId) {
      lastHud.current = next;
      setHud(next);
    }
    const previousCheckpoint = checkpointRef.current;
    if (previous && previous.walking !== next.walking && previous.attempt === next.attempt) {
      emitCue('door');
    }
    if (previous && next.streetSoundId !== previous.streetSoundId) emitCue(next.streetSound);
    if (next.swimming && !previous?.swimming) clearControls();
    if (next.mission === 'running' && next.checkpoint > (previousCheckpoint.attempt === next.attempt ? previousCheckpoint.index : 0)) {
      emitCue('checkpoint');
    }
    checkpointRef.current = {attempt: next.attempt, index: next.checkpoint};

    if ((next.mission === 'delivered' || next.mission === 'expired') && next.attempt > handledAttempt.current) {
      handledAttempt.current = next.attempt;
      const time = Math.max(0.1, Math.round((DELIVERY_SECONDS - next.remaining) * 10) / 10);
      const completed = next.mission === 'delivered';
      const paid = completed && commit(recordDelivery(progressRef.current, next.attempt, time));
      setResult({attempt: next.attempt, time, completed, paid});
      if (completed) emitCue('result');
      showOverlay('result');
    }
  }, [attempt, commit, showOverlay, emitCue, clearControls]);

  function recenterCamera() {
    orbit.value = 0;
    pitch.value = 0;
  }

  function toggleRun() {
    const next = !running;
    autoRun.value = next;
    setRunning(next);
  }

  function sendStreetAction(kind: StreetAction['kind']) {
    actionId.current += 1;
    streetAction.value = {kind, id: actionId.current, weapon: equippedWeapon.value};
  }

  function equipWeapon(next: Weapon) {
    equippedWeapon.value = next;
    setWeapon(next);
  }

  function startRun() {
    clearControls();
    recenterCamera();
    const nextAttempt = Math.max(Date.now(), attempt.value + 1, progressRef.current.lastSuccessfulAttempt + 1);
    attempt.value = nextAttempt;
    setHud(current => current && ({
      ...current,
      attempt: nextAttempt,
      mission: 'running',
      checkpoint: 0,
      remaining: DELIVERY_SECONDS,
      walking: false,
      pace: 0,
      nitro: 1,
      boosting: false,
      swimming: false,
      hit: false,
      knockdown: false,
    }));
    setResult(null);
    showOverlay(null);
  }

  function enterOrExit() {
    clearControls();
    recenterCamera();
    interaction.value += 1;
  }

  function retrySave() {
    if (result && commit(recordDelivery(progressRef.current, result.attempt, result.time))) {
      setResult({...result, paid: true});
    }
  }

  useGameAudio({
    driving: hud?.walking === false,
    speed: hud?.speed ?? 0,
    pace: hud?.swimming ? 0 : hud?.pace ?? 0,
    steps: hud?.steps ?? 0,
    paused: !introDone || overlay !== null || !active || !focused,
    muted: progress.muted,
  }, cue);

  const steering = hud?.walking === false;
  const isDelivering = hud?.mission === 'running';
  const showHud = hud && introDone && !overlay;
  const kmh = Math.round(Math.abs(hud?.speed ?? 0) * 3.6);

  return (
    <GestureHandlerRootView style={styles.root}>
      {focused && <StatusBar hidden />}
      <GameScene
        key={`scene-${sceneKey}`}
        joystick={joystick}
        orbit={orbit}
        pitch={pitch}
        autoRun={autoRun}
        throttle={gas}
        brake={brake}
        steerLeft={steerLeft}
        steerRight={steerRight}
        nitro={nitro}
        paused={paused}
        interaction={interaction}
        attempt={attempt}
        engineLevel={engineLevel}
        streetAction={streetAction}
        equippedWeapon={equippedWeapon}
        onHud={onHud}
        onAssetsLoaded={setAssetsLoaded}
      />

      {showHud && (
        <>
          <GameControls joystick={joystick} orbit={orbit} pitch={pitch} throttle={gas}
            brake={brake} steerLeft={steerLeft} steerRight={steerRight} nitro={nitro} walking={hud.walking} />
          <View style={styles.hud} pointerEvents="box-none">
            <View style={styles.instrumentColumn} pointerEvents="box-none">
              {isDelivering && (
                <View style={styles.instrument}>
                  <Ionicons name="flag" color={MINT} size={15} />
                  <Text style={styles.instrumentText}>{hud.checkpoint + 1}/{city.checkpoints.length} ? {Math.ceil(hud.remaining)}s</Text>
                </View>
              )}
              {steering && (
                <Pressable style={styles.speedometer} accessibilityRole="button" accessibilityLabel={`${kmh} kilometers per hour. Sound horn`}
                  onPress={() => emitCue('horn')}>
                  <Text style={styles.speed}>{kmh}<Text style={styles.speedUnits}> km/h</Text></Text>
                  <View style={styles.nitroTrack}><View style={[styles.nitroFill, {width: `${hud.nitro * 100}%`}]} /></View>
                </Pressable>
              )}
              {(hud.exitRequested || hud.exitBlocked) && (
                <Text style={styles.instrumentText}>{hud.exitRequested ? 'Stopping?' : 'Move away from the wall to exit'}</Text>
              )}
            </View>
            <View style={styles.mapColumn} pointerEvents="box-none">
              <HudButton icon="pause" label="Pause Open City" onPress={() => showOverlay('pause')} />
              <Minimap hud={hud} open={() => showOverlay('map')} />
            </View>
          </View>
          {hud.walking && !hud.swimming && (weapon !== 'fists' || hud.hit) && (
            <View pointerEvents="none" style={styles.reticle}>
              <Ionicons name={hud.hit ? 'close' : 'add'} size={20} color={hud.knockdown ? MINT : hud.hit ? PINK : WHITE} />
            </View>
          )}
          {hud.canInteract && (
            <View style={styles.vehicleAction} pointerEvents="box-none">
              <HudButton icon={steering ? hud.exitRequested ? 'close' : 'exit-outline' : 'enter-outline'}
                label={steering ? hud.exitRequested ? 'Cancel exit' : 'Exit Ferrari' : 'Enter Ferrari'}
                onPress={enterOrExit} marked={!steering} />
            </View>
          )}
          {hud.walking && !hud.swimming && (
            <>
              <View style={styles.runControl} pointerEvents="box-none">
                <HudButton icon={running ? 'stop' : 'walk'} caption={running ? 'Stop' : 'Run'}
                  label={running ? 'Stop continuous run' : 'Start continuous run'} onPress={toggleRun} marked={running} />
              </View>
              <View style={styles.streetControls} pointerEvents="box-none">
                <View style={styles.loadout} accessibilityLabel="Weapons">
                  {WEAPONS.map(slot => (
                    <Pressable key={slot} accessibilityRole="button" accessibilityState={{selected: slot === weapon}}
                      accessibilityLabel={`Equip ${weaponInfo[slot].label}`} onPress={() => equipWeapon(slot)}
                      style={({pressed}) => [styles.slot, slot === weapon && styles.slotSelected, pressed && styles.dimmed]}>
                      <Ionicons name={WEAPON_ICON[slot]} size={14} color={slot === weapon ? MINT : WHITE} />
                      <Text style={[styles.slotText, slot === weapon && styles.slotTextSelected]}>{weaponInfo[slot].label}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.streetRow} pointerEvents="box-none">
                  <HudButton icon="arrow-up-circle-outline" label="Jump" onPress={() => sendStreetAction('jump')} />
                  <HudButton icon={WEAPON_ICON[weapon]} label={weapon === 'fists' ? 'Punch' : 'Fire ' + weaponInfo[weapon].label}
                    caption={weapon === 'fists' ? 'Punch' : 'Fire'} onPress={() => sendStreetAction('attack')} marked />
                </View>
              </View>
            </>
          )}
        </>
      )}

      {!introDone && (
        <CityLoading key={`loading-${sceneKey}`} assets={assetsLoaded} ready={loadedScene} failed={loadFailed && !loadedScene}
          finish={finishIntro} back={() => navigation.goBack()} retry={() => {
            setLoadFailed(false);
            setAssetsLoaded(0);
            setSceneKey(key => key + 1);
          }} />
      )}

      {overlay === 'map' && hud && <FullCityMap hud={hud} close={() => showOverlay(null)} />}
      {overlay && overlay !== 'map' && (
        <View style={styles.shade} accessibilityViewIsModal>
          <LinearGradient colors={['#30203c', '#17111f']} style={styles.panel}>
            <View style={styles.panelHeader}>
              <View style={styles.panelAccent} />
              <Text accessibilityRole="header" style={styles.panelTitle}>
                {overlay === 'pause' ? 'Paused' : result?.completed ? 'Delivery complete' : 'Time?s up'}
              </Text>
            </View>
            {overlay === 'pause' ? (
              <>
                <Action icon="play" title="Resume" onPress={() => showOverlay(null)} />
                <View style={styles.panelActions}>
                  {!isDelivering && <Action icon="flag-outline" title="Delivery" onPress={startRun} secondary />}
                  <Action icon={progress.muted ? 'volume-mute' : 'volume-high'}
                    title={progress.muted ? 'Sound off' : 'Sound on'}
                    onPress={() => {
                      const next = {...progressRef.current, muted: !progress.muted};
                      if (!commit(next)) setProgress(next);
                    }} secondary />
                  <Action icon="exit-outline" title="Back to Games" onPress={() => navigation.goBack()} secondary />
                </View>
              </>
            ) : result && (
              <>
                <Text style={styles.panelDetail}>{result.completed
                  ? `${result.time.toFixed(1)}s${result.paid ? ` ? +$${DELIVERY_REWARD}` : ''}`
                  : 'Follow the marked checkpoints to finish the route.'}</Text>
                <Action icon="flag" title="New delivery" onPress={startRun} />
                <View style={styles.panelActions}>
                  {result.completed && !result.paid && <Action icon="refresh" title="Retry save" onPress={retrySave} secondary />}
                  <Action icon="car-outline" title="Free drive" onPress={() => showOverlay(null)} secondary />
                </View>
              </>
            )}
            {saveError && <Text style={styles.error}>Local progress couldn?t be saved.</Text>}
          </LinearGradient>
        </View>
      )}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: '#314658'},
  hud: {
    position: 'absolute',
    left: 14,
    right: 14,
    top: 9,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  instrumentColumn: {alignItems: 'flex-start', gap: 5},
  instrument: {flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, paddingHorizontal: 8,
    backgroundColor: '#21172cbb', borderLeftWidth: 2, borderLeftColor: MINT},
  instrumentText: {color: WHITE, fontSize: 12, fontWeight: '700'},
  speedometer: {paddingHorizontal: 8, paddingBottom: 7, backgroundColor: '#21172cbb'},
  speed: {color: WHITE, fontSize: 26, fontWeight: '900', fontVariant: ['tabular-nums'], letterSpacing: -0.8},
  speedUnits: {fontSize: 10, fontWeight: '700', letterSpacing: 0},
  nitroTrack: {width: 74, height: 3, backgroundColor: '#ffffff30', overflow: 'hidden'},
  nitroFill: {height: '100%', backgroundColor: MINT},
  mapColumn: {flexDirection: 'row', alignItems: 'flex-start', gap: 6},
  iconButton: {minWidth: 46, minHeight: 46, borderRadius: 12, backgroundColor: '#241831da', borderColor: '#dcadd978',
    borderWidth: 1, alignItems: 'center', justifyContent: 'center'},
  captionButton: {minWidth: 62, minHeight: 47, gap: 1, paddingHorizontal: 6},
  buttonCaption: {fontSize: 10, fontWeight: '800', color: WHITE, textTransform: 'uppercase'},
  darkCaption: {color: INK},
  selectedControl: {backgroundColor: PINK, borderColor: '#fff0f9'},
  reticle: {position: 'absolute', left: '50%', top: '50%', marginLeft: -10, marginTop: -10, opacity: 0.86},
  vehicleAction: {position: 'absolute', bottom: 18, left: '50%', marginLeft: -23},
  runControl: {position: 'absolute', left: 24, bottom: 123},
  streetControls: {position: 'absolute', right: 22, bottom: 14, alignItems: 'flex-end', gap: 7},
  streetRow: {flexDirection: 'row', gap: 8},
  loadout: {flexDirection: 'row', backgroundColor: '#21182de8', borderRadius: 11, borderWidth: 1, borderColor: '#856880',
    padding: 3, gap: 2},
  slot: {minWidth: 51, minHeight: 42, paddingHorizontal: 5, borderRadius: 7, gap: 1,
    justifyContent: 'center', alignItems: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent'},
  slotSelected: {backgroundColor: '#375056', borderBottomColor: MINT},
  slotText: {color: '#f3deee', fontSize: 9, fontWeight: '800', textTransform: 'uppercase'},
  slotTextSelected: {color: MINT},
  action: {minHeight: 48, paddingHorizontal: 17, borderRadius: 10, backgroundColor: PINK, borderBottomWidth: 3,
    borderColor: '#c365a1', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9},
  secondary: {backgroundColor: '#3b2a49', borderColor: '#695071', borderWidth: 1, borderBottomWidth: 2},
  dimmed: {opacity: 0.70, transform: [{scale: 0.97}]},
  actionText: {color: INK, fontWeight: '900', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.55},
  secondaryText: {color: WHITE},
  shade: {...StyleSheet.absoluteFillObject, backgroundColor: '#100d1cbd', alignItems: 'center', justifyContent: 'center', padding: 12},
  panel: {borderColor: '#bb81bd', borderWidth: 1, borderRadius: 16, padding: 19, width: '100%', maxWidth: 550, gap: 10},
  panelHeader: {flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 2},
  panelAccent: {width: 4, height: 25, borderRadius: 1, backgroundColor: MINT, transform: [{skewX: '-12deg'}]},
  panelTitle: {color: WHITE, fontSize: 31, fontWeight: '900', fontStyle: 'italic', letterSpacing: 0.5, textTransform: 'uppercase'},
  panelDetail: {color: '#e6d3e6', fontSize: 14},
  panelActions: {flexDirection: 'row', flexWrap: 'wrap', gap: 7},
  error: {color: '#ffc6ae', fontSize: 12},
});
