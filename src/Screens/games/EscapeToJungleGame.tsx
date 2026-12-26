import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, AppState, BackHandler, Image, Linking, ImageBackground, NativeModules, Pressable, ScrollView, StatusBar, StyleSheet, Text, Vibration, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useFocusEffect, useIsFocused, useNavigation} from '@react-navigation/native';
import {Gesture, GestureDetector, GestureHandlerRootView} from 'react-native-gesture-handler';
import {useSharedValue} from 'react-native-worklets-core';
import Animated, {useAnimatedStyle, useSharedValue as useVisualValue} from 'react-native-reanimated';
import Ionicons from 'react-native-vector-icons/Ionicons';
import LinearGradient from 'react-native-linear-gradient';
import analytics from '@react-native-firebase/analytics';
import {TestIds} from 'react-native-google-mobile-ads';
import DeviceInfo from 'react-native-device-info';
import Orientation from 'react-native-orientation-locker';
import RNFS from 'react-native-fs';
import config from '../../../app.json';
import {useRewardedAction, type RewardedTelemetry} from '../../Utils/useRewardedAction';
import {wallpaper} from '../../Utils/Wallpaper';
import {HUD_WHITE, hudControls} from '../../Games/OpenCity/hudControls';
import EscapeScene, {type AdventureCommand, type AdventureHud} from '../../Games/EscapeToJungle/EscapeScene';
import {LEVEL, LEVELS, type Action, type Puzzle} from '../../Games/EscapeToJungle/level';
import {AD_CAP, AD_REWARD, HINT_PRICE, beginLevel, buyHint, equipEscapeOutfit, grantAdReward, loadEscape,
  saveCheckpoint, toggleEscapeSetting, useEscapeProgress, utcDay, type Hint} from '../../Games/EscapeToJungle/save';

const COVER = require('../../assets/game/escape-to-jungle/cover.jpg');
const WALLPAPER = require('../../assets/game/jungle-run/canopy-wallpaper.jpg');
const UNIT = __DEV__ ? TestIds.REWARDED : config.escapeToJungle.rewardedAdUnitId || undefined;
const STICK_SIZE = 124;
const STICK_TRAVEL = 36;
const STICK_DEAD_ZONE = 7;

function stickPosition(x: number, y: number) {
  'worklet';
  const dx = x - STICK_SIZE / 2;
  const dy = STICK_SIZE / 2 - y;
  const distance = Math.hypot(dx, dy);
  if (distance <= STICK_DEAD_ZONE) return {x: 0, y: 0};
  const amount = Math.min(1, (distance - STICK_DEAD_ZONE) / (STICK_TRAVEL - STICK_DEAD_ZONE));
  return {x: dx / distance * amount, y: dy / distance * amount};
}

const GOLD = '#f4d297', INK = '#172c25', IVORY = '#f5ebd0';
const NAMES = {ranger: 'Canopy Ranger', amber: 'Amber Scout', river: 'River Guide', orchid: 'Orchid Explorer'};
const ACTIONS: Record<Action, {label: string; object: string}> = {
  crate: {label: 'Grip / release', object: 'Timber crate'},
  diverter: {label: 'Rotate', object: 'Stone diverter'},
  crank: {label: 'Turn crank', object: 'Bridge crank'},
  root: {label: 'Step over', object: 'Fallen root'},
  marker: {label: 'Reach trail marker', object: 'Ranger marker'},
};
const placements = new Map<string, string>();
const pendingAds = new Map<string, Date>();
type Icon = React.ComponentProps<typeof Ionicons>['name'];
type Panel = 'pause' | 'wallet' | 'hint' | 'settings' | 'credits' | 'save' | null;

function log(event: string, fields: Record<string, string | number> = {}) {
  void analytics().logEvent(event, {level: LEVEL.id, ...fields}).catch(() => {});
}
function payReward(shownAt: Date, id: string) {
  try {
    if (grantAdReward(shownAt, id)) log('escape_ad_earned', {placement: placements.get(id) ?? 'unknown', coins: AD_REWARD});
    pendingAds.delete(id);
  } catch {
    pendingAds.set(id, shownAt);
  }
}
function flushRewards() {
  for (const [id, shownAt] of pendingAds) payReward(shownAt, id);
}
function Button({label, onPress, icon, secondary, disabled}: {
  label: string; onPress: () => void; icon?: Icon; secondary?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
      style={({pressed}) => [styles.button, secondary && styles.secondary, (pressed || disabled) && styles.dimmed]}>
      {icon && <Ionicons name={icon} size={19} color={secondary ? IVORY : INK} />}
      <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
    </Pressable>
  );
}
function RoundButton({icon, label, onPress, hud = false}: {icon: Icon; label: string; onPress: () => void; hud?: boolean}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({pressed}) => [styles.round, hud ? hudControls.button : styles.menuRound, pressed && styles.dimmed]}>
      <Ionicons name={icon} color={hud ? HUD_WHITE : IVORY} size={23} />
    </Pressable>
  );
}
function Wallet({balance, open, hud = false}: {balance: number; open: () => void; hud?: boolean}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={'Wallet, ' + balance + ' coins'} onPress={open}
      style={({pressed}) => [styles.wallet, hud ? hudControls.button : styles.menuWallet, pressed && styles.dimmed]}>
      <Ionicons name="ellipse" size={12} color={hud ? HUD_WHITE : GOLD} />
      <Text style={[styles.balance, hud && styles.hudLabel]}>{balance.toLocaleString()}</Text>
    </Pressable>
  );
}
function hintText(puzzle: Puzzle, owned: Hint | undefined, detent: number) {
  if (!owned) return '';
  if (puzzle === 'yard') return owned === 'action'
    ? 'Face either end of the crate and grip it. Move along the rails until it settles onto the marked plate.'
    : 'Follow the chain from the service gate to the bronze plate at the end of the guide channel.';
  if (owned === 'clue') return 'The carved arrows trace the channel from the diverter to the wooden drive wheel.';
  return detent === 2 ? 'The long channel is flowing. Walk to the bridge crank and turn it to lower the deck.'
    : 'Tap Rotate at the stone diverter until water follows the long channel to the drive wheel.';
}
export default function EscapeToJungleGame() {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const progress = useEscapeProgress(state => state.progress);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [landscapeReady, setLandscapeReady] = useState(false);
  const [start, setStart] = useState<ReturnType<typeof beginLevel> | null>(null);
  const [hud, setHud] = useState<AdventureHud | null>(null);
  const [ready, setReady] = useState(false);
  const [results, setResults] = useState<{coins: number} | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [bootError, setBootError] = useState(false);
  const [applying, setApplying] = useState(false);
  const [day, setDay] = useState(() => utcDay());
  const [paying, setPaying] = useState(false);
  const attempt = useRef<string | null>(null);
  const epoch = useRef(0);
  const pending = useRef<AdventureHud | null>(null);
  const lastRevision = useRef(0);
  const lastReset = useRef(0);
  const lastStage = useRef(0);
  const loadStarted = useRef(0);
  const firstFrame = useRef(false);
  const crossing = useRef<AdventureHud['crossing']>('clear');
  const placement = useRef('wallet');
  const walletBack = useRef<Panel>(null);
  const move = useVisualValue({x: 0, y: 0});
  const look = useVisualValue({yaw: 0, pitch: 0});
  const paused = useSharedValue(true);
  const command = useSharedValue<AdventureCommand>({id: 0, kind: 'recenter'});
  const thumbStyle = useAnimatedStyle(() => ({transform: [
    {translateX: move.value.x * STICK_TRAVEL}, {translateY: -move.value.y * STICK_TRAVEL},
  ]}));
  const resetInput = useCallback(() => {
    move.value = {x: 0, y: 0};
  }, [move]);

  useLayoutEffect(() => {
    Orientation.lockToLandscape();
  }, []);

  useFocusEffect(useCallback(() => {
    Orientation.lockToLandscape();
    return () => {
      paused.value = true;
      resetInput();
      if (DeviceInfo.isTablet()) Orientation.unlockAllOrientations();
      else Orientation.lockToPortrait();
    };
  }, [paused, resetInput]));
  const send = useCallback((kind: AdventureCommand['kind']) => {
    command.value = {id: command.value.id + 1, kind};
  }, [command]);
  const boot = useCallback(() => {
    try { loadEscape(); flushRewards(); setBootError(false); }
    catch { setBootError(true); }
  }, []);
  useEffect(() => { boot(); }, [boot]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      setActive(state === 'active');
      if (state !== 'active') { paused.value = true; resetInput(); }
      else { Orientation.lockToLandscape(); setDay(utcDay()); flushRewards(); }
    });
    return () => sub.remove();
  }, [paused, resetInput]);
  useEffect(() => {
    const interval = setInterval(() => setDay(utcDay()), 15_000);
    return () => clearInterval(interval);
  }, []);
  useEffect(() => {
    paused.value = !focused || !active || !landscapeReady || !ready || panel !== null || results !== null;
    if (paused.value) resetInput();
  }, [active, focused, landscapeReady, panel, paused, ready, resetInput, results]);

  const leaveForLevels = useCallback(() => {
    epoch.current += 1;
    attempt.current = null;
    paused.value = true;
    pending.current = null;
    resetInput();
    setPanel(null);
    setNotice('');
    setHud(null);
    setReady(false);
    setResults(null);
    setStart(null);
  }, [paused, resetInput]);
  useEffect(() => {
    if (!focused) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (panel === 'save') return true;
      if (panel) {
        setPanel(panel === 'wallet' ? walletBack.current : null);
        return true;
      }
      if (results || (start && !ready)) {
        leaveForLevels();
        return true;
      }
      if (start) {
        paused.value = true;
        setPanel('pause');
        return true;
      }
      return false;
    });
    return () => listener.remove();
  }, [focused, leaveForLevels, panel, paused, ready, results, start]);
  useEffect(() => {
    if (!start || ready || !active || !focused || !landscapeReady || loadError) return;
    const timeout = setTimeout(() => setLoadError(true), 25_000);
    return () => clearTimeout(timeout);
  }, [active, focused, landscapeReady, loadAttempt, loadError, ready, start]);

  const storeHud = useCallback((id: string, next: AdventureHud) => {
    if (attempt.current !== id || epoch.current !== loadAttempt) return;
    setHud(next);
    if (next.crossing !== crossing.current) {
      crossing.current = next.crossing;
      if (next.crossing === 'warning' && useEscapeProgress.getState().progress?.settings.sound) {
        NativeModules.SoundModule?.playSound('step', .74, .24);
      }
    }
    if (next.resets !== lastReset.current) {
      lastReset.current = next.resets;
      if (next.cause) log('escape_checkpoint_reset', {cause: next.cause, checkpoint: next.checkpoint.checkpoint});
      if (useEscapeProgress.getState().progress?.settings.haptics) Vibration.vibrate(35);
      setNotice(next.cause === 'boar' ? 'Back at the checkpoint. Wait in the rock alcove.'
        : next.cause === 'water' ? 'Back at the checkpoint. Use the bridge deck to cross.' : 'Checkpoint restarted');
    }
    if (next.checkpoint.checkpoint > lastStage.current) {
      lastStage.current = next.checkpoint.checkpoint;
      log('escape_checkpoint', {checkpoint: next.checkpoint.checkpoint});
    }
    if (next.revision <= lastRevision.current) return;
    try {
      const first = !useEscapeProgress.getState().progress?.cleared.includes(LEVEL.id);
      const reward = saveCheckpoint(id, next.checkpoint);
      const saved = useEscapeProgress.getState().progress;
      lastRevision.current = next.revision;
      pending.current = null;
      setPanel(value => value === 'save' ? null : value);
      if (reward > 0 && !next.checkpoint.complete) {
        setNotice('+' + reward + ' coins');
        if (saved?.settings.sound) NativeModules.SoundModule?.playSound('tap', 1.08, .35);
      }
      if (next.checkpoint.complete) {
        paused.value = true;
        if (saved?.settings.sound) NativeModules.SoundModule?.playSound('win', 1, .42);
        const coins = saved?.active?.earned ?? reward;
        log(first ? 'escape_first_clear' : 'escape_replay_clear', {coins});
        setResults({coins});
      }
    } catch {
      pending.current = next;
      paused.value = true;
      setPanel('save');
    }
  }, [loadAttempt, paused]);
  const sceneReady = useCallback((id: string) => {
    if (attempt.current !== id || epoch.current !== loadAttempt || firstFrame.current) return;
    firstFrame.current = true;
    log('escape_scene_ready', {load_ms: Date.now() - loadStarted.current});
    setReady(true);
  }, [loadAttempt]);
  function openLevel(resume: boolean) {
    try {
      const checkpoint = beginLevel(resume);
      attempt.current = checkpoint.attempt;
      firstFrame.current = false;
      loadStarted.current = Date.now();
      pending.current = null;
      lastRevision.current = 0;
      lastReset.current = 0;
      lastStage.current = checkpoint.checkpoint;
      crossing.current = 'clear';
      command.value = {id: 0, kind: 'recenter'};
      look.value = {yaw: 0, pitch: 0};
      paused.value = true;
      resetInput();
      setLoadAttempt(++epoch.current);
      setLoadError(false);
      setReady(false);
      setStart(checkpoint);
      setHud(null);
      setResults(null);
      setPanel(null);
      setNotice('');
      log(resume ? 'escape_resume' : 'escape_start');
    } catch {
      setNotice('The level could not be saved. Try again.');
    }
  }
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(''), 3700);
    return () => clearTimeout(timeout);
  }, [notice]);
  const adCount = progress?.receipts[day]?.length ?? 0;
  const offer = panel === 'wallet' || panel === 'pause' || panel === 'hint' || (results !== null && panel === null);
  const telemetry = useMemo<RewardedTelemetry>(() => ({
    requested: id => {
      placements.set(id, placement.current);
      if (placements.size > 50) placements.delete(placements.keys().next().value!);
    },
    opened: id => log('escape_ad_shown', {placement: placements.get(id) ?? 'unknown'}),
    skipped: id => log('escape_ad_skipped', {placement: placements.get(id) ?? 'unknown'}),
    failed: (id, shown) => log('escape_ad_failed', {placement: placements.get(id) ?? placement.current, shown: shown ? 1 : 0}),
    paid: (id, value) => log('escape_ad_paid', {placement: placements.get(id) ?? 'unknown',
      value: value.value, currency: value.currency, precision: value.precision}),
  }), []);
  const ad = useRewardedAction(UNIT, !!progress && (offer && adCount < AD_CAP || paying) && focused,
    payReward, false, telemetry);
  useEffect(() => {
    if (ad.status !== 'playing' && ad.status !== 'ready' && paying) setPaying(false);
  }, [ad.status, paying]);

  function rewardButton(from: 'wallet' | 'pause' | 'hint' | 'results') {
    if (adCount >= AD_CAP) return <Text style={styles.muted}>Daily video limit reached</Text>;
    if (ad.status === 'unavailable') return <Text style={styles.muted}>Reward video unavailable</Text>;
    const label = ad.status === 'ready' ? 'Watch ad  +30 coins'
      : ad.status === 'retry' ? 'Retry loading video' : ad.status === 'playing' ? 'Playing video...' : 'Loading video...';
    return <Button label={label} icon="play-circle-outline" secondary
      disabled={ad.status !== 'ready' && ad.status !== 'retry'}
      onPress={() => {
        const count = useEscapeProgress.getState().progress?.receipts[utcDay()]?.length ?? 0;
        if (!focused || count >= AD_CAP) return;
        placement.current = from;
        if (ad.status === 'ready') {
          log('escape_ad_offer', {placement: from});
          setPaying(true);
        }
        ad.watch();
      }} />;
  }
  function openWallet(from: Panel) {
    walletBack.current = from;
    paused.value = true;
    setPanel('wallet');
  }
  const reduced = progress?.settings.reducedMotion ?? false;
  const gesture = useMemo(() => {
    const stick = Gesture.Pan().minDistance(0).maxPointers(1).shouldCancelWhenOutside(false)
      .onBegin(({x, y}) => { move.value = stickPosition(x, y); })
      .onUpdate(({x, y}) => { move.value = stickPosition(x, y); })
      .onFinalize(() => { move.value = {x: 0, y: 0}; });
    const camera = Gesture.Pan().minDistance(3).maxPointers(1).shouldCancelWhenOutside(false)
      .onChange(({changeX, changeY}) => {
        const sensitivity = reduced ? .004 : .0065;
        const yaw = look.value.yaw - changeX * sensitivity;
        look.value = {
          yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)),
          pitch: look.value.pitch + changeY * sensitivity,
        };
      });
    stick.simultaneousWithExternalGesture(camera);
    camera.simultaneousWithExternalGesture(stick);
    return {stick, camera};
  }, [look, move, reduced]);

  async function applyWallpaper() {
    if (!wallpaper || applying) return;
    const source = Image.resolveAssetSource(WALLPAPER);
    const uri = /^[a-z]+:/i.test(source.uri) ? source.uri : 'android.resource://' + DeviceInfo.getBundleId() + '/drawable/' + source.uri;
    let path: string | undefined;
    setApplying(true);
    try {
      path = await wallpaper.prepareParallaxImage(uri);
      if (await wallpaper.setParallaxWallpaper(path)) log('escape_wallpaper_set');
    } catch {
      setNotice('The wallpaper could not be set. Try again.');
    } finally {
      if (path) void RNFS.unlink(path).catch(() => {});
      setApplying(false);
    }
  }

  const checkpoint = hud?.checkpoint ?? start;
  const puzzle: Puzzle | null = !checkpoint?.gate ? 'yard' : !checkpoint.bridge ? 'river' : null;
  const ownedHint = puzzle ? progress?.hints[LEVEL.id]?.[puzzle] : undefined;
  const hint = puzzle ? hintText(puzzle, ownedHint, checkpoint?.detent ?? 0) : '';
  const action = hud?.action ? ACTIONS[hud.action] : null;
  const objective = !checkpoint?.gate ? 'Open the service gate' : !checkpoint.bridge ? 'Restore the river crossing' : 'Reach the ranger marker';
  const context = hud?.waiting ? 'Preparing the next area...' : hud?.crossing === 'warning' ? 'Leaves are rustling. Wait in the alcove.'
    : hud?.crossing === 'occupied' ? 'Boar crossing. Stay clear.'
    : action ? hud?.action === 'crank' && checkpoint?.detent !== 2 ? 'Send water to the wheel to unlock the crank.'
      : hud?.action === 'diverter' ? 'Stone diverter  ' + ((checkpoint?.detent ?? 0) + 1) + '/3'
      : hud?.action === 'crate' ? hud.gripping ? 'Move along the rails to the plate.' : 'Grip the timber crate from either end.'
      : action.object
    : !checkpoint?.gate ? 'Use the left stick to walk. Drag on the right to look around.' : '';
  const actionLabel = hud?.action === 'crate' ? hud.gripping ? 'Release crate' : 'Grip crate' : action?.label ?? 'Interact';
  const canInteract = !!action && !(hud?.action === 'crank' && checkpoint?.detent !== 2);
  const cleared = progress?.cleared.includes(LEVEL.id);
  const resumable = !!progress?.active && !progress.active.complete;

  return (
    <GestureHandlerRootView style={styles.root}
      onLayout={({nativeEvent: {layout}}) => setLandscapeReady(layout.width > layout.height)}>
      {focused && <StatusBar hidden />}
      {start && progress && !loadError && !results && (
        <EscapeScene key={loadAttempt} start={start} outfit={progress.equipped}
          rendering={focused && active && landscapeReady} paused={paused} move={move} look={look} command={command}
          performance={progress.settings.performance} reducedMotion={reduced} hintPuzzle={ownedHint === 'action' ? puzzle : null}
          onHud={storeHud} onReady={sceneReady} />
      )}
      {(!start || results || !ready || !landscapeReady) && (
        <ImageBackground source={COVER} style={StyleSheet.absoluteFillObject} resizeMode="cover">
          <LinearGradient colors={['#142b2266', '#11261cba', '#0b1d17']} locations={[0, .48, 1]}
            style={StyleSheet.absoluteFillObject} />
        </ImageBackground>
      )}
      {!!start && ready && landscapeReady && !results && panel === null && (
        <>
          <GestureDetector gesture={gesture.camera}><View accessible={false} collapsable={false} style={styles.orbitRegion} /></GestureDetector>
          <SafeAreaView pointerEvents="box-none" style={styles.gameTop} edges={['top', 'left', 'right']}>
            <View style={styles.gameHeader}>
              <RoundButton hud icon="pause" label="Pause" onPress={() => {paused.value = true; setPanel('pause');}} />
              <Text style={styles.objective}>{objective}</Text>
              {progress && <Wallet hud balance={progress.wallet} open={() => openWallet(null)} />}
            </View>
            {!!context && <Text accessibilityLiveRegion="polite" style={styles.context}>{context}</Text>}
          </SafeAreaView>
          <SafeAreaView pointerEvents="box-none" style={styles.controls} edges={['bottom', 'left', 'right']}>
            <GestureDetector gesture={gesture.stick}>
              <View accessibilityLabel="Movement thumbstick" collapsable={false} style={[hudControls.button, styles.stick]}>
                <Animated.View style={[hudControls.button, styles.thumb, thumbStyle]}>
                  <Ionicons name="move" size={26} color={HUD_WHITE} />
                </Animated.View>
              </View>
            </GestureDetector>
            <View style={styles.actions}>
              <View style={styles.controlTools}>
                {puzzle && <RoundButton hud icon="bulb-outline" label="Puzzle hints" onPress={() => {paused.value = true; setPanel('hint');}} />}
                <RoundButton hud icon="locate-outline" label="Recenter camera" onPress={() => send('recenter')} />
              </View>
              <Pressable accessibilityRole="button" accessibilityState={{disabled: !canInteract}}
                disabled={!canInteract} onPress={() => send('interact')}
                style={({pressed}) => [hudControls.button, styles.interact, canInteract && hudControls.selected,
                  (pressed || !canInteract) && styles.dimmed]}>
                <Ionicons name="hand-left-outline" size={21} color={HUD_WHITE} />
                <Text style={[styles.buttonText, styles.hudLabel]}>{actionLabel}</Text>
              </Pressable>
            </View>
          </SafeAreaView>
        </>
      )}

      {(!start || results || !ready || !landscapeReady || panel !== null) && (
        <SafeAreaView style={styles.screen}>
          {!start || !!results ? (
            <>
              <View style={styles.top}>
                <RoundButton icon="arrow-back" label={results ? 'Back to levels' : 'Back to games'}
                  onPress={results ? leaveForLevels : () => navigation.goBack()} />
                {progress && <Wallet balance={progress.wallet} open={() => openWallet(null)} />}
              </View>
              <ScrollView contentContainerStyle={styles.menu} showsVerticalScrollIndicator={false}>
                <Text style={styles.heading}>{results ? 'Escaped' : 'Escape to Jungle'}</Text>
                <View style={styles.menuColumn}>
                  {results ? (
                    <View style={styles.panel}>
                      <Text style={styles.levelName}>{LEVEL.title}</Text>
                      <Text style={styles.muted}>{results.coins} coins earned</Text>
                      <Button label="Replay" icon="refresh-outline" onPress={() => openLevel(false)} />
                      <Button label="Levels" icon="list-outline" secondary onPress={leaveForLevels} />
                      {rewardButton('results')}
                    </View>
                  ) : bootError ? (
                    <View style={styles.panel}><Text style={styles.copy}>The save could not be opened.</Text>
                      <Button label="Retry save" onPress={boot} /></View>
                  ) : progress ? (
                    <>
                      {LEVELS.map(level => (
                        <View key={level.id} style={styles.panel}>
                          <Text style={styles.levelName}>{level.title}</Text>
                          <Text style={styles.muted}>Restore the waterworks, cross the river and find the ranger trail.</Text>
                          <Button label={resumable ? 'Resume' : cleared ? 'Replay' : 'Play'} icon="play" onPress={() => openLevel(resumable)} />
                        </View>
                      ))}
                      <View style={styles.row}>
                        <Button label="Settings" icon="settings-outline" secondary onPress={() => setPanel('settings')} />
                        <Button label="Credits" icon="information-circle-outline" secondary onPress={() => setPanel('credits')} />
                      </View>
                    </>
                  ) : <ActivityIndicator size="large" color={GOLD} />}
                </View>
              </ScrollView>
            </>
          ) : (!ready || !landscapeReady) && !panel ? (
            <View style={styles.loading}>
              <Text style={styles.levelName}>{LEVEL.title}</Text>
              {loadError ? <>
                <Text style={styles.copy}>The scene could not load.</Text>
                <Button label="Retry" icon="reload" onPress={() => openLevel(true)} />
              </> : <>
                <ActivityIndicator size="large" color={GOLD} />
                <Text style={styles.copy}>Preparing the level...</Text>
              </>}
              <Button label="Levels" secondary onPress={leaveForLevels} />
            </View>
          ) : null}
          {panel && progress && (
            <View style={styles.overlay}>
              <ScrollView contentContainerStyle={styles.overlayScroll} keyboardShouldPersistTaps="handled">
                <View style={[styles.panel, styles.dialog]}>
                  <View style={styles.panelTop}>
                    <Text style={styles.levelName}>
                      {panel === 'pause' ? 'Paused' : panel === 'hint' ? 'Puzzle hints' : panel === 'wallet' ? 'Wallet'
                        : panel === 'settings' ? 'Settings' : panel === 'credits' ? 'Credits' : 'Save interrupted'}
                    </Text>
                    {panel !== 'save' && <RoundButton icon="close" label="Close" onPress={() => setPanel(panel === 'wallet' ? walletBack.current : null)} />}
                  </View>
                  {panel === 'pause' && <>
                    <Button label="Resume" icon="play" onPress={() => setPanel(null)} />
                    <Button label="Restart checkpoint" icon="refresh-outline" secondary onPress={() => {send('retry'); setPanel(null);}} />
                    <Button label="Wallet" icon="wallet-outline" secondary onPress={() => openWallet('pause')} />
                    <Button label="Settings" icon="settings-outline" secondary onPress={() => setPanel('settings')} />
                    {rewardButton('pause')}
                    <Button label="Levels" icon="list-outline" secondary onPress={leaveForLevels} />
                    <Button label="Exit game" icon="exit-outline" secondary onPress={() => navigation.goBack()} />
                  </>}
                  {panel === 'hint' && puzzle && <>
                    <Text style={styles.copy}>{puzzle === 'yard' ? 'Service gate' : 'River sluice'}</Text>
                    {!!hint && <Text style={styles.hint}>{hint}</Text>}
                    {ownedHint !== 'action' && <>
                      <Button label={ownedHint ? 'Reveal next action  10 coins' : 'Reveal clue  5 coins'}
                        icon="bulb-outline" disabled={progress.wallet < HINT_PRICE[ownedHint ? 'action' : 'clue']}
                        onPress={() => {
                          try {
                            const type = ownedHint ? 'action' : 'clue';
                            if (buyHint(puzzle, type)) log('escape_hint_bought', {puzzle, hint: type, coins: HINT_PRICE[type]});
                          } catch {setNotice('The hint was not saved. Try again.');}
                        }} />
                      <Text style={styles.muted}>Balance  {progress.wallet} coins</Text>
                      {progress.wallet < HINT_PRICE[ownedHint ? 'action' : 'clue'] && rewardButton('hint')}
                    </>}
                    {(hud?.action === 'crate' || hud?.action === 'diverter' || hud?.action === 'crank') && (
                      <Button label="Reset mechanism" icon="reload" secondary onPress={() => {send('reset'); setPanel(null);}} />
                    )}
                  </>}
                  {panel === 'wallet' && <>
                    <Text style={styles.copy}>{progress.wallet.toLocaleString()} coins</Text>
                    {rewardButton('wallet')}
                    {pendingAds.size > 0 && <Button label="Retry saving reward" secondary onPress={() => {
                      flushRewards();
                      if (pendingAds.size) setNotice('The reward is pending. Try saving again.');
                    }} />}
                    {progress.wallpaper && <Button label={applying ? 'Preparing wallpaper...' : 'Set unlocked jungle wallpaper'}
                      icon="image-outline" disabled={applying} secondary onPress={() => {void applyWallpaper();}} />}
                  </>}
                  {panel === 'settings' && <>
                    {([
                      ['reducedMotion', 'Reduced camera motion'],
                      ['performance', '30 FPS performance mode'],
                      ['sound', 'Sound'],
                      ['haptics', 'Haptics'],
                    ] as const).map(([key, label]) => (
                      <Button key={key} label={label + (progress.settings[key] ? '  On' : '  Off')} secondary
                        onPress={() => {
                          try { toggleEscapeSetting(key); } catch {setNotice('Setting could not be saved.');}
                        }} />
                    ))}
                    {!start && <Text style={styles.copy}>Ranger outfits</Text>}
                    {!start && progress.owned.map(outfit => <Button key={outfit}
                      label={progress.equipped === outfit ? NAMES[outfit] + '  Equipped' : NAMES[outfit]}
                      secondary disabled={progress.equipped === outfit} onPress={() => {
                        try { equipEscapeOutfit(outfit); } catch {setNotice('Outfit could not be saved.');}
                      }} />)}
                  </>}
                  {panel === 'credits' && <>
                    <Text style={styles.copy}>Wild boar by Animundo, CC BY 4.0. Optimized for mobile.</Text>
                    <Button label="Animundo model and license" secondary onPress={() => {
                      void Linking.openURL('https://animundo.app/en-us/animals/wild_boar/').catch(() => setNotice('The source page could not open.'));
                    }} />
                    <Text style={styles.copy}>Kingfisher and monkey by Mint, CC0. Rainforest assets by Poly Haven, Mint and Grab3D.</Text>
                  </>}
                  {panel === 'save' && <>
                    <Text style={styles.copy}>Your checkpoint and rewards could not be saved.</Text>
                    <Button label="Retry save" icon="reload" onPress={() => {
                      if (attempt.current && pending.current) storeHud(attempt.current, pending.current);
                    }} />
                  </>}
                </View>
              </ScrollView>
            </View>
          )}
        </SafeAreaView>
      )}
      {!!notice && <View pointerEvents="none" style={styles.toast}><Text accessibilityLiveRegion="polite" style={styles.copy}>{notice}</Text></View>}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: '#10241c'},
  screen: {...StyleSheet.absoluteFillObject, flex: 1},
  top: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 20, marginTop: 10},
  menu: {flexGrow: 1, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between',
    columnGap: 24, paddingHorizontal: 26, paddingTop: 8, paddingBottom: 22},
  menuColumn: {flex: 1, maxWidth: 420, gap: 9},
  heading: {width: '38%', color: IVORY, fontSize: 44, lineHeight: 46, fontFamily: 'serif', fontWeight: '700', letterSpacing: -2,
    textShadowColor: '#0b211e', textShadowOffset: {width: 0, height: 2}, textShadowRadius: 9},
  panel: {borderRadius: 22, padding: 16, gap: 11, borderWidth: 1, borderColor: '#5c795f', backgroundColor: '#182e26f5'},
  levelName: {color: IVORY, fontSize: 25, fontFamily: 'serif', fontWeight: '700'},
  muted: {color: '#b0c7b3', fontSize: 14, lineHeight: 20},
  copy: {color: IVORY, fontSize: 15, lineHeight: 22},
  hint: {color: GOLD, fontSize: 16, lineHeight: 23},
  button: {minHeight: 44, borderRadius: 12, paddingHorizontal: 15, paddingVertical: 9, backgroundColor: GOLD,
    justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: 8},
  secondary: {backgroundColor: '#2b4a3b', borderWidth: 1, borderColor: '#648273'},
  buttonText: {fontSize: 15, color: INK, fontWeight: '800', textAlign: 'center'},
  secondaryText: {color: IVORY},
  dimmed: {opacity: .53},
  round: {width: 47, height: 47, borderRadius: 16},
  menuRound: {backgroundColor: '#152a24eb', borderWidth: 1, borderColor: '#698274',
    justifyContent: 'center', alignItems: 'center'},
  wallet: {minHeight: 42, borderRadius: 15, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 7},
  menuWallet: {backgroundColor: '#152a24ed', borderWidth: 1, borderColor: '#7c765c'},
  hudLabel: {color: HUD_WHITE},
  balance: {fontSize: 14, color: GOLD, fontVariant: ['tabular-nums'], fontWeight: '800'},
  row: {flexDirection: 'row', gap: 9, flexWrap: 'wrap'},
  panelTop: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10},
  overlay: {...StyleSheet.absoluteFillObject, backgroundColor: '#0c1d16b5'},
  overlayScroll: {flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 18},
  dialog: {width: '100%', maxWidth: 460},
  loading: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 22},
  orbitRegion: {...StyleSheet.absoluteFillObject, left: '42%'},
  gameTop: {position: 'absolute', top: 0, left: 9, right: 9, alignItems: 'stretch', gap: 7},
  gameHeader: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 7},
  objective: {flex: 1, maxWidth: 440, color: IVORY, backgroundColor: '#142a22ea', textAlign: 'center', fontWeight: '700', fontSize: 13,
    overflow: 'hidden', borderRadius: 12, paddingVertical: 9, paddingHorizontal: 6},
  context: {alignSelf: 'center', maxWidth: '96%', textAlign: 'center', borderRadius: 12, color: IVORY,
    backgroundColor: '#132820e9', fontSize: 13, fontWeight: '700', paddingHorizontal: 11, paddingVertical: 7, overflow: 'hidden'},
  controls: {position: 'absolute', bottom: 11, left: 14, right: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end'},
  stick: {width: STICK_SIZE, height: STICK_SIZE, borderRadius: STICK_SIZE / 2},
  thumb: {width: 49, height: 49, borderRadius: 25},
  actions: {alignItems: 'flex-end', gap: 8},
  controlTools: {flexDirection: 'row', gap: 8},
  interact: {minHeight: 58, width: 152, borderRadius: 18, flexDirection: 'row', gap: 8},
  toast: {position: 'absolute', bottom: 24, maxWidth: '46%', alignSelf: 'center', borderRadius: 10, padding: 10, backgroundColor: '#132820f2'},
});
