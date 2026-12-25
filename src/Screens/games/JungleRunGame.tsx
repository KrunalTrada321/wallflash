import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator, Alert, AppState, BackHandler, Image, ImageBackground, NativeModules, Pressable,
  ScrollView, StatusBar, StyleSheet, Switch, Text, Vibration, View,
} from 'react-native';
import {useFocusEffect, useIsFocused, useNavigation} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import LinearGradient from 'react-native-linear-gradient';
import DeviceInfo from 'react-native-device-info';
import RNFS from 'react-native-fs';
import {TestIds} from 'react-native-google-mobile-ads';
import analytics from '@react-native-firebase/analytics';
import {useSharedValue} from 'react-native-worklets-core';
import config from '../../../app.json';
import JungleScene, {JungleOutfitPreview, type RunHud} from '../../Games/JungleRun/JungleScene';
import {dateKey, SEGMENT_LENGTH, type Mode, type Move, type RunStart} from '../../Games/JungleRun/runner';
import {
  AD_COINS, AD_LIMIT, buyContinue, buyOrEquip, CONTINUE_PRICES, DAILY_GOAL, grantAdCoins, leaveRun,
  OUTFITS, recoverRun, saveRun, startRun, toggleSetting, useJungleProgress, WALLPAPER_DISTANCE,
  type OutfitId,
} from '../../Games/JungleRun/progress';
import {useRewardedAction} from '../../Utils/useRewardedAction';
import {wallpaper} from '../../Utils/Wallpaper';

const COVER = require('../../assets/game/jungle-run/cover.jpg');
const JUNGLE_WALLPAPER = require('../../assets/game/jungle-run/canopy-wallpaper.jpg');
const rewardedUnit = __DEV__ ? TestIds.REWARDED : config.jungleRun.rewardedAdUnitId || config.openCity.rewardedAdUnitId;
const forest = '#102a21';
const mint = '#dcebc8';
const gold = '#ffc66f';
const paper = '#fff2d7';
const blankHud: RunHud = {distance: 0, coins: 0, hazard: null, fork: false};

type Page = 'menu' | 'countdown' | 'playing' | 'pause' | 'result' | 'shop' | 'settings' | 'wallpaper';
type Icon = React.ComponentProps<typeof Ionicons>['name'];

function log(event: string, properties: Record<string, string | number> = {}) {
  void analytics().logEvent(event, properties).catch(() => {});
}

function sound(name: 'tap' | 'step' | 'incomplete', rate = 1) {
  if (useJungleProgress.getState().settings.sound) NativeModules.SoundModule?.playSound(name, rate, .42);
}

function Action({label, icon, onPress, subtle, disabled}: {
  label: string; icon?: Icon; onPress: () => void; subtle?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{disabled: !!disabled}} disabled={disabled}
      onPress={onPress} style={({pressed}) => [styles.button, subtle && styles.buttonSubtle, (pressed || disabled) && styles.dim]}>
      {icon && <Ionicons name={icon} size={19} color={subtle ? paper : forest} />}
      <Text style={[styles.buttonText, subtle && styles.buttonTextSubtle]}>{label}</Text>
    </Pressable>
  );
}

function IconButton({icon, label, onPress}: {icon: Icon; label: string; onPress: () => void}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={onPress} style={styles.iconButton}>
      <Ionicons name={icon} size={22} color={paper} />
    </Pressable>
  );
}

function Wallet({value}: {value: number}) {
  return (
    <View style={styles.wallet} accessibilityLabel={`${value} coins`}>
      <Ionicons name="ellipse" size={14} color={gold} />
      <Text style={styles.walletText}>{value.toLocaleString()}</Text>
    </View>
  );
}

function tutorialText(distance: number) {
  if (distance < SEGMENT_LENGTH) return 'Swipe left or right to change lanes';
  const offset = distance % SEGMENT_LENGTH;
  const now = offset >= 11 && offset < 14.55;
  if (distance < SEGMENT_LENGTH * 2) return now ? 'Swipe up now' : 'Jump over the root';
  return now ? 'Swipe down now' : 'Slide under the timber beam';
}

function failureText(hazard: RunHud['hazard']) {
  switch (hazard) {
    case 'block': return 'Change lanes to avoid the barrier.';
    case 'root': return 'Swipe up just before the root.';
    case 'beam': return 'Swipe down just before the low beam.';
    case 'gap': return 'Jump the gap or switch to a clear lane.';
    case 'rubble': return 'Swipe up before the fallen stones or change lanes.';
    case 'vines': return 'Swipe down just before the hanging vines.';
    case 'fire': return 'Jump high over the fire vent or take a clear lane.';
    case 'rope': return 'Jump toward the hanging rope to catch it.';
    case 'gate': return 'Slide while the gate rises or take a clear lane.';
    default: return '';
  }
}

export default function JungleRunGame() {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const progress = useJungleProgress();
  const [page, setPage] = useState<Page>('menu');
  const [run, setRun] = useState<RunStart | null>(null);
  const [hud, setHud] = useState<RunHud>(blankHud);
  const [ready, setReady] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [preview, setPreview] = useState<OutfitId>(progress.equipped);
  const [applying, setApplying] = useState(false);
  const [adShowing, setAdShowing] = useState(false);
  const paused = useSharedValue(true);
  const command = useSharedValue<{id: number; move: Move}>({id: 0, move: 'left'});
  const nextCommand = useRef(0);
  const touchStart = useRef<{x: number; y: number} | null>(null);
  const latest = useRef(blankHud);
  const runRef = useRef<RunStart | null>(null);
  const pageRef = useRef<Page>('menu');
  const adPlacement = useRef('shop');
  const today = dateKey();
  const adCount = progress.adReceipts[today]?.length ?? 0;
  const price = run?.mode === 'endless' ? CONTINUE_PRICES[run.continues] : undefined;
  const canOfferAd = page === 'shop' || (page === 'result' && price !== undefined && progress.wallet < price);
  const onReward = useCallback((shownAt: Date, attempt: string) => {
    const balance = useJungleProgress.getState().wallet;
    try {
      grantAdCoins(shownAt, attempt);
      if (useJungleProgress.getState().wallet > balance) log('jungle_reward_earned', {placement: adPlacement.current, coins: AD_COINS});
    } catch {
      Alert.alert('Coins could not be saved', 'Your previous balance is still available.');
    }
  }, []);
  const ad = useRewardedAction(rewardedUnit, (adShowing || (canOfferAd && adCount < AD_LIMIT)) && focused, onReward);

  useEffect(() => {
    if (adShowing && ad.status !== 'playing' && ad.status !== 'ready') setAdShowing(false);
  }, [ad.status, adShowing]);

  const changePage = useCallback((next: Page) => {
    pageRef.current = next;
    paused.value = next !== 'playing' || AppState.currentState !== 'active';
    setPage(next);
  }, [paused]);

  useEffect(() => {
    try { recoverRun(); } catch { Alert.alert('Save unavailable', 'Jungle Run could not read your last run.'); }
    const subscription = AppState.addEventListener('change', state => {
      const foreground = state === 'active';
      setActive(foreground);
      if (!foreground) {
        paused.value = true;
        if (pageRef.current === 'playing') changePage('pause');
      }
    });
    return () => subscription.remove();
  }, [changePage, paused]);

  useFocusEffect(useCallback(() => () => {
    paused.value = true;
    if (pageRef.current === 'playing') changePage('pause');
  }, [changePage, paused]));

  useEffect(() => {
    if (page !== 'countdown' || ready) return;
    const timeout = setTimeout(() => setTimedOut(true), 12_000);
    return () => clearTimeout(timeout);
  }, [page, ready, run]);

  useEffect(() => {
    if (!active || !focused || page !== 'countdown' || !ready) return;
    const timer = setTimeout(() => {
      if (countdown > 1) setCountdown(value => value - 1);
      else changePage('playing');
    }, 650);
    return () => clearTimeout(timer);
  }, [active, focused, page, ready, countdown, changePage]);

  const openRun = useCallback((next: RunStart) => {
    const firstHud = {...blankHud, coins: next.coins, distance: next.distance};
    latest.current = firstHud;
    runRef.current = next;
    nextCommand.current = 0;
    command.value = {id: 0, move: 'left'};
    setHud(firstHud);
    setRun(next);
    setReady(false);
    setTimedOut(false);
    setCountdown(3);
    changePage('countdown');
  }, [changePage, command]);

  const begin = (mode: Mode) => {
    const start = () => {
      try {
        openRun(startRun(mode));
        sound('tap');
        log('jungle_run_start', {mode});
      } catch {
        Alert.alert('Run could not start', 'Your progress could not be saved.');
      }
    };
    if (useJungleProgress.getState().active?.status === 'resume') {
      Alert.alert('Start a new run?', 'This ends the run you paid to continue.', [
        {text: 'Cancel', style: 'cancel'}, {text: 'Start new run', onPress: start},
      ]);
    } else start();
  };

  const readyScene = useCallback((source: RunStart) => {
    const current = runRef.current;
    if (current?.id === source.id && current.continues === source.continues) {
      setTimedOut(false);
      setReady(true);
    }
  }, []);
  const receiveHud = useCallback((source: RunStart, next: RunHud) => {
    const current = runRef.current;
    if (!current || current.id !== source.id || current.continues !== source.continues || latest.current.outcome) return;
    if (next.coins > latest.current.coins) sound('step', 1.26);
    latest.current = next;
    setHud(next);
    try {
      saveRun(current, next, next.outcome);
    } catch {
      paused.value = true;
      if (!next.outcome) {
        changePage('pause');
        Alert.alert('Progress could not be saved', 'Resume to retry saving this run.');
        return;
      }
      Alert.alert('Progress could not be saved', 'Choose Main menu to retry saving your coins.');
    }
    if (next.outcome) {
      if (next.outcome === 'failed') {
        sound('incomplete');
        if (useJungleProgress.getState().settings.haptics) Vibration.vibrate(34);
      }
      log('jungle_run_end', {mode: current.mode, distance: Math.floor(next.distance),
        coins: next.coins, cause: next.hazard ?? next.outcome, continues: current.continues});
      changePage('result');
    }
  }, [changePage, paused]);

  const returnToMenu = useCallback(() => {
    try {
      leaveRun(runRef.current ?? undefined, latest.current);
      runRef.current = null;
      setRun(null);
      changePage('menu');
    } catch {
      Alert.alert('Progress could not be saved', 'Try leaving the run again.');
    }
  }, [changePage]);

  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (ad.status === 'playing') return true;
      const current = pageRef.current;
      if (current === 'menu') return false;
      if (current === 'playing') changePage('pause');
      else if (current === 'pause') {
        setCountdown(3);
        changePage('countdown');
      } else if (current === 'result' || current === 'countdown') returnToMenu();
      else changePage('menu');
      return true;
    });
    return () => subscription.remove();
  }, [ad.status, changePage, returnToMenu]));

  function continueRun() {
    try {
      const next = buyContinue();
      if (next) {
        log('jungle_continue', {number: next.continues, cost: CONTINUE_PRICES[next.continues - 1]});
        openRun(next);
      }
    } catch {
      Alert.alert('Could not continue', 'Your coin balance is unchanged.');
    }
  }

  function chooseOutfit(outfit: OutfitId) {
    try {
      const wasOwned = useJungleProgress.getState().owned.includes(outfit);
      buyOrEquip(outfit);
      if (!wasOwned && useJungleProgress.getState().owned.includes(outfit)) log('jungle_outfit_bought', {outfit});
      sound('tap');
    } catch {
      Alert.alert('Outfit could not be saved', 'Try again.');
    }
  }

  async function applyWallpaper() {
    if (!wallpaper || applying) return;
    const source = Image.resolveAssetSource(JUNGLE_WALLPAPER);
    const uri = /^[a-z]+:/i.test(source.uri) ? source.uri : `android.resource://${DeviceInfo.getBundleId()}/drawable/${source.uri}`;
    let path: string | undefined;
    setApplying(true);
    try {
      path = await wallpaper.prepareParallaxImage(uri);
      if (await wallpaper.setParallaxWallpaper(path)) log('jungle_wallpaper_set');
    } catch (error) {
      Alert.alert('Could not set wallpaper', error instanceof Error ? error.message : 'Try again.');
    } finally {
      if (path) void RNFS.unlink(path).catch(() => {});
      setApplying(false);
    }
  }

  const rewardButton = (placement: string) => {
    if (adCount >= AD_LIMIT) return <Text style={styles.muted}>Daily video limit reached</Text>;
    const label = ad.status === 'ready' ? `Watch video · +${AD_COINS} coins` :
      ad.status === 'retry' ? 'Retry loading video' : ad.status === 'playing' ? 'Playing video…' :
      ad.status === 'loading' ? 'Loading video…' : 'Video unavailable';
    return <Action label={label} icon="play-circle-outline" subtle disabled={ad.status !== 'ready' && ad.status !== 'retry'}
      onPress={() => {
        if (ad.status === 'ready') {
          adPlacement.current = placement;
          setAdShowing(true);
          log('jungle_reward_selected', {placement});
        }
        ad.watch();
      }} />;
  };

  const playField = run !== null && (page === 'countdown' || page === 'playing' || page === 'pause' || page === 'result');
  const outfit = OUTFITS.find(item => item.id === preview) ?? OUTFITS[0];
  const daily = progress.daily.day === today ? progress.daily : {coins: 0, best: 0};
  const readSwipe = (x: number, y: number) => {
    const touch = touchStart.current;
    if (!touch) return;
    const dx = x - touch.x;
    const dy = y - touch.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 23) return;
    const move = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy < 0 ? 'jump' : 'slide');
    command.value = {id: ++nextCommand.current, move};
    touchStart.current = null;
  };

  return (
    <View style={styles.screen}>
      {focused && <StatusBar hidden />}
      {!playField && (
        <ImageBackground source={COVER} resizeMode="cover" style={StyleSheet.absoluteFillObject}>
          <LinearGradient colors={['#0c231863', '#1025199c', '#0d1c15']} style={StyleSheet.absoluteFillObject} />
        </ImageBackground>
      )}
      {playField && run && (
        <JungleScene start={run} outfit={progress.equipped}
          paused={paused} input={command} onReady={readyScene} onHud={receiveHud}
          reducedMotion={progress.settings.reducedMotion} performance={progress.settings.performance} rendering={active && focused} />
      )}
      {page === 'playing' && (
        <View
          accessible={false}
          style={StyleSheet.absoluteFillObject}
          onStartShouldSetResponder={() => true}
          onResponderGrant={event => {
            touchStart.current = {x: event.nativeEvent.pageX, y: event.nativeEvent.pageY};
          }}
          onResponderMove={event => readSwipe(event.nativeEvent.pageX, event.nativeEvent.pageY)}
          onResponderRelease={event => {
            readSwipe(event.nativeEvent.pageX, event.nativeEvent.pageY);
            touchStart.current = null;
          }}
          onResponderTerminate={() => { touchStart.current = null; }}
        />
      )}
      {(page === 'playing' || page === 'countdown') && (
        <View pointerEvents="box-none" style={[styles.hud, {top: insets.top + 14}]}>
          <View style={styles.distance}><Text style={styles.distanceValue}>{Math.floor(hud.distance)} m</Text></View>
          <Wallet value={hud.coins} />
          <IconButton icon="pause" label="Pause" onPress={() => changePage('pause')} />
        </View>
      )}
      {page === 'playing' && (run?.mode === 'tutorial' || hud.fork || hud.hint) && (
        <View pointerEvents="none" style={[styles.hint, {bottom: insets.bottom + 32}]}>
          <Text style={styles.hintText}>{run?.mode === 'tutorial' ? tutorialText(hud.distance) :
            hud.hint ?? 'Fork ahead  ·  Left: safer  ·  Right: more coins'}</Text>
        </View>
      )}
      {page === 'countdown' && (
        <View pointerEvents={timedOut ? 'auto' : 'none'} style={styles.centerOverlay}>
          {ready ? <Text style={styles.countdown}>{countdown}</Text> : (
            <View style={styles.loading}>
              {timedOut ? <><Text style={styles.body}>The 3D trail did not load.</Text>
                <Action label="Back to menu" onPress={returnToMenu} /></> :
                <><ActivityIndicator color={gold} /><Text style={styles.body}>Loading trail…</Text></>}
            </View>
          )}
        </View>
      )}
      {page === 'menu' && (
        <ScrollView contentContainerStyle={[styles.menu, {paddingTop: insets.top + 14, paddingBottom: insets.bottom + 22}]}>
          <View style={styles.nav}>
            <IconButton icon="chevron-back" label="Back to Games" onPress={() => navigation.goBack()} />
            <Wallet value={progress.wallet} />
            <IconButton icon="settings-outline" label="Settings" onPress={() => changePage('settings')} />
          </View>
          <View style={styles.hero}>
            <Text style={styles.title}>Jungle Run</Text>
            <Text style={styles.body}>Race the flood. Choose your trail.</Text>
          </View>
          <View style={styles.sheet}>
            <View style={styles.row}>
              <View><Text style={styles.muted}>Best distance</Text><Text style={styles.metric}>{progress.best} m</Text></View>
              <View><Text style={styles.muted}>No continues</Text><Text style={styles.metric}>{progress.cleanBest} m</Text></View>
            </View>
            {progress.active?.status === 'resume' ? (
              <Action label="Resume paid continue" icon="play" onPress={() => {
                const checkpoint = useJungleProgress.getState().active;
                if (checkpoint?.status === 'resume') openRun(checkpoint);
              }} />
            ) : (
              <Action label={progress.tutorial ? 'Play Endless' : 'Learn to Run'} icon="play"
                onPress={() => begin(progress.tutorial ? 'endless' : 'tutorial')} />
            )}
            <Action label={daily.best ? `Daily Trail · Best ${daily.best} m` : 'Daily Trail'} icon="calendar-outline" subtle onPress={() => begin('daily')} />
            <Text style={styles.challenge}>Daily challenge  ·  {Math.min(DAILY_GOAL, daily.coins)}/{DAILY_GOAL} coins  ·  +75 reward</Text>
            <View style={styles.menuLinks}>
              <Pressable accessibilityRole="button" onPress={() => { setPreview(progress.equipped); changePage('shop'); }} style={styles.menuLink}>
                <Ionicons name="shirt-outline" size={20} color={gold} /><Text style={styles.body}>Outfits</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => changePage('wallpaper')} style={styles.menuLink}>
                <Ionicons name="image-outline" size={20} color={gold} /><Text style={styles.body}>Wallpaper</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      )}
      {(page === 'result' || page === 'pause') && (
        <ScrollView contentContainerStyle={[styles.modal, {paddingTop: insets.top + 22, paddingBottom: insets.bottom + 22}]}>
          <View style={styles.sheet}>
            <Text style={styles.heading}>{page === 'pause' ? 'Paused' : hud.outcome === 'completed' ? 'Trail training complete' : 'Run ended'}</Text>
            <View style={styles.row}>
              <View><Text style={styles.muted}>Distance</Text><Text style={styles.metric}>{Math.floor(hud.distance)} m</Text></View>
              <View><Text style={styles.muted}>Collected</Text><Text style={styles.metric}>{hud.coins} coins</Text></View>
            </View>
            {page === 'result' && <Text style={styles.challenge}>Score · {(10 * Math.floor(hud.distance) + 25 * hud.coins).toLocaleString()}</Text>}
            {page === 'pause' ? (
              <Action label="Resume" icon="play" onPress={() => { setCountdown(3); changePage('countdown'); }} />
            ) : (
              <>
                {!!failureText(hud.hazard) && <Text style={styles.body}>{failureText(hud.hazard)}</Text>}
                {price !== undefined && (
                  <>
                    <View style={styles.row}><Text style={styles.muted}>Wallet · {2 - (run?.continues ?? 0)} continues left</Text><Wallet value={progress.wallet} /></View>
                    <Action label={`Continue · ${price} coins`} icon="refresh" onPress={continueRun}
                      disabled={progress.wallet < price || ad.status === 'playing'} />
                    {progress.wallet < price && rewardButton('continue')}
                  </>
                )}
                <Action label={hud.outcome === 'completed' ? 'Play Endless' : 'Play Again'} icon="play" subtle={price !== undefined}
                  disabled={ad.status === 'playing'}
                  onPress={() => begin(hud.outcome === 'completed' ? 'endless' : run?.mode ?? 'endless')} />
              </>
            )}
            <Action label="Main menu" subtle disabled={ad.status === 'playing'} onPress={returnToMenu} />
          </View>
        </ScrollView>
      )}
      {(page === 'shop' || page === 'settings' || page === 'wallpaper') && (
        <ScrollView contentContainerStyle={[styles.subpage, {paddingTop: insets.top + 14, paddingBottom: insets.bottom + 24}]}>
          <View style={styles.nav}>
            <IconButton icon="chevron-back" label="Main menu" onPress={() => { if (ad.status !== 'playing' && !applying) changePage('menu'); }} />
            <Wallet value={progress.wallet} />
          </View>
          <View style={styles.sheet}>
            <Text style={styles.heading}>{page === 'shop' ? 'Ranger Outfits' : page === 'settings' ? 'Settings' : 'Canopy Wallpaper'}</Text>
            {page === 'shop' && (
              <>
                {active && focused && ad.status !== 'playing' && (
                  <View pointerEvents="none" style={styles.outfitPreview}>
                    <JungleOutfitPreview outfit={preview} />
                  </View>
                )}
                {OUTFITS.map(item => (
                  <Pressable accessibilityRole="button" accessibilityState={{selected: preview === item.id}}
                    onPress={() => setPreview(item.id)} key={item.id} style={[styles.outfit, preview === item.id && styles.outfitSelected]}>
                    <View style={[styles.swatch, {backgroundColor: item.color}]}><Ionicons name="shirt" size={19} color={forest} /></View>
                    <Text style={[styles.body, styles.flex]}>{item.name}</Text>
                    <Text style={styles.muted}>{progress.equipped === item.id ? 'Equipped' : progress.owned.includes(item.id) ? 'Owned' : `${item.price} coins`}</Text>
                  </Pressable>
                ))}
                <Action label={progress.equipped === outfit.id ? 'Equipped' : progress.owned.includes(outfit.id) ? 'Equip outfit' : `Buy · ${outfit.price} coins`}
                  disabled={progress.equipped === outfit.id || (!progress.owned.includes(outfit.id) && progress.wallet < outfit.price)}
                  onPress={() => chooseOutfit(outfit.id)} />
                {rewardButton('shop')}
              </>
            )}
            {page === 'settings' && (
              <>
                {([
                  ['sound', 'Sound effects'], ['haptics', 'Vibration'], ['reducedMotion', 'Reduced camera motion'],
                  ['performance', 'Performance preset'],
                ] as const).map(([key, label]) => (
                  <View style={styles.setting} key={key}>
                    <Text style={styles.body}>{label}</Text>
                    <Switch accessibilityLabel={label} value={progress.settings[key]} onValueChange={() => {
                      try { toggleSetting(key); } catch { Alert.alert('Setting could not be saved'); }
                    }} trackColor={{true: '#7eae69'}} />
                  </View>
                ))}
                <Action label="Replay tutorial" icon="school-outline" subtle onPress={() => begin('tutorial')} />
              </>
            )}
            {page === 'wallpaper' && (
              <>
                <Image source={JUNGLE_WALLPAPER} style={styles.wallpaper} resizeMode="cover" />
                {progress.best >= WALLPAPER_DISTANCE
                  ? <Action label={applying ? 'Preparing…' : 'Set 3D Wallpaper'} icon="image-outline"
                      disabled={applying || !wallpaper?.prepareParallaxImage} onPress={() => { void applyWallpaper(); }} />
                  : <Text style={styles.body}>Reach {WALLPAPER_DISTANCE} m in Endless to unlock this wallpaper. Best: {progress.best} m.</Text>}
              </>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: '#142c20'},
  flex: {flex: 1},
  menu: {flexGrow: 1, paddingHorizontal: 20, gap: 16},
  subpage: {paddingHorizontal: 20, gap: 26},
  nav: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  hero: {flexGrow: 1, minHeight: 155, justifyContent: 'flex-end', paddingBottom: 4},
  title: {fontSize: 54, color: paper, fontWeight: '900', letterSpacing: -2.4, textShadowColor: '#08190d', textShadowRadius: 15},
  heading: {fontSize: 30, fontWeight: '900', letterSpacing: -.75, color: paper},
  sheet: {backgroundColor: '#12291ff5', borderColor: '#63805b77', borderWidth: 1, borderRadius: 24, padding: 17, gap: 13},
  row: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10},
  metric: {fontSize: 22, fontWeight: '800', color: paper},
  body: {fontSize: 15, color: mint, fontWeight: '600'},
  muted: {fontSize: 13, color: '#a8c09b', fontWeight: '600'},
  challenge: {fontSize: 13, color: '#c4d9b4', textAlign: 'center', paddingVertical: 1},
  button: {minHeight: 50, borderRadius: 14, backgroundColor: gold, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 8, paddingHorizontal: 8},
  buttonSubtle: {backgroundColor: '#274435', borderColor: '#507351', borderWidth: 1},
  buttonText: {fontSize: 15, fontWeight: '900', color: forest, textAlign: 'center'},
  buttonTextSubtle: {color: paper},
  dim: {opacity: .47},
  iconButton: {width: 45, height: 45, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#143126ed', borderColor: '#507351', borderWidth: 1},
  wallet: {flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: '#11271ceb', paddingVertical: 8,
    paddingHorizontal: 13, borderRadius: 17, borderColor: '#6f704c', borderWidth: 1},
  walletText: {fontSize: 16, fontWeight: '800', color: paper},
  menuLinks: {flexDirection: 'row', gap: 10},
  menuLink: {flex: 1, minHeight: 46, borderRadius: 12, backgroundColor: '#1e382a', flexDirection: 'row',
    justifyContent: 'center', alignItems: 'center', gap: 7},
  hud: {position: 'absolute', left: 14, right: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10},
  distance: {backgroundColor: '#11271ced', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7},
  distanceValue: {fontSize: 22, color: paper, fontWeight: '900'},
  hint: {position: 'absolute', alignSelf: 'center', maxWidth: '90%', paddingVertical: 10, paddingHorizontal: 16,
    borderRadius: 16, backgroundColor: '#11271ced'},
  hintText: {color: paper, textAlign: 'center', fontWeight: '800', fontSize: 14},
  centerOverlay: {...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center'},
  loading: {backgroundColor: '#11271cec', padding: 22, borderRadius: 22, gap: 12, minWidth: 175, alignItems: 'center'},
  countdown: {color: paper, fontSize: 86, fontWeight: '900', textShadowRadius: 18, textShadowColor: '#10231b'},
  modal: {flexGrow: 1, justifyContent: 'center', paddingHorizontal: 20, backgroundColor: '#081b14a9'},
  outfit: {flexDirection: 'row', alignItems: 'center', gap: 10, padding: 9, borderRadius: 10, borderWidth: 1, borderColor: '#355744'},
  outfitPreview: {height: 160, borderRadius: 12, overflow: 'hidden', backgroundColor: '#274337'},
  outfitSelected: {borderColor: gold, backgroundColor: '#2a4433'},
  swatch: {width: 32, height: 32, borderRadius: 8, justifyContent: 'center', alignItems: 'center'},
  setting: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 45},
  wallpaper: {width: '100%', height: 280, borderRadius: 14},
});
