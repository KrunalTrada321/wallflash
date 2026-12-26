import React, {memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {useStore} from 'zustand';
import {useShallow} from 'zustand/react/shallow';
import {
  AppState,
  BackHandler,
  Image,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useFocusEffect, useIsFocused, useNavigation} from '@react-navigation/native';
import {Gesture, GestureDetector, GestureHandlerRootView} from 'react-native-gesture-handler';
import Animated, {useAnimatedStyle, useSharedValue as useUIValue, type SharedValue} from 'react-native-reanimated';
import {useSharedValue} from 'react-native-worklets-core';
import DeviceInfo from 'react-native-device-info';
import Orientation from 'react-native-orientation-locker';
import Ionicons from 'react-native-vector-icons/Ionicons';
import LinearGradient from 'react-native-linear-gradient';
import CityScene, {type CityFrameStats, type GameHud, type JobCommand, type VehicleCommand} from '../../Games/OpenCity/CityScene';
import GameControls from '../../Games/OpenCity/GameControls';
import {BikeHud} from '../../Games/OpenCity/BikeHud';
import {isBike} from '../../Games/OpenCity/bikes';
import {OUTFITS, OUTFIT_IDS, type OutfitId} from '../../Games/OpenCity/outfits';
import CityLoading, {type OpenCitySession} from '../../Games/OpenCity/CityLoading';
import ArcadeCabinet from '../../Games/OpenCity/ArcadeCabinet';
import {FullCityMap, Minimap, type MapViewport} from '../../Games/OpenCity/CityMap';
import {findStreetRoute, harborWaypoint, type Waypoint} from '../../Games/OpenCity/navigation';
import {useGameAudio, type AudioCue, type CueEvent} from '../../Games/OpenCity/audio';
import city from '../../Games/OpenCity/waterfront.json';
import {CAMPAIGN, MISSION_IDS, VEHICLES, VEHICLE_IDS, missionUnlocked,
  type MissionId, type VehicleId} from '../../Games/OpenCity/campaign';
import {rewardDay, useCoinReward} from '../../Games/OpenCity/rewarded';
import {
  AD_COINS,
  AD_DAILY_LIMIT,
  buyEngineUpgrade,
  creditRewardedAd,
  enginePrice,
  equipOutfit,
  finishJob,
  initialProgress,
  purchaseOutfit,
  purchaseVehicle,
  readProgress,
  readLocation,
  saveLocation,
  recordHarborProgress,
  type Progress,
} from '../../Games/OpenCity/progress';
import {createProgressStore, selectDisplayedProgress} from '../../Games/OpenCity/progressStore';
import {WEAPONS, weaponInfo, type StreetAction, type Weapon} from '../../Games/OpenCity/streetLife';
import {defaultGraphics} from '../../Games/OpenCity/runtime';
import {MAX_ENGINE_LEVEL} from '../../Games/OpenCity/simulation';
import {HUD_WHITE, hudControls} from '../../Games/OpenCity/hudControls';
import {OUTFIT_PREVIEWS, VEHICLE_PREVIEWS} from '../../Games/OpenCity/shopPreviews';
import {AIRPORT_PLANES, isPlane} from '../../Games/OpenCity/airportDistrict';

const GameScene = memo(CityScene);
const MINT = '#8ce9e3';
const INK = '#221425';
const WHITE = '#fff5fb';
const PINK = '#ff9ecb';
const GOLD = '#ffd58b';
const WEAPON_ICON = {fists: 'hand-left', gun: 'locate'};
const PLANE_LABELS = new Set(AIRPORT_PLANES.map(({vehicle}) => VEHICLES[vehicle].name));
const SHOP_TABS = ['Earn coins', 'Cars', 'Bikes', 'Boats & aircraft', 'Outfits'] as const;
const MALL_FLOORS = ['Shops', 'Food hall', 'Arcade', 'Sky lounge'];
type ShopTab = typeof SHOP_TABS[number];
const SHOP_VEHICLES = {
  Cars: VEHICLE_IDS.filter(id => VEHICLES[id].mode === 'road' && !isBike(id)),
  Bikes: VEHICLE_IDS.filter(isBike),
  'Boats & aircraft': VEHICLE_IDS.filter(id => VEHICLES[id].mode !== 'road'),
};
type Overlay = 'pause' | 'result' | 'map' | 'briefing' | 'wallet' | 'arcade' | null;
type Result = {id: MissionId; attempt: number; checkpoint: number; completed: boolean; time: number; paid: boolean; coins: number};

function Action({title, icon, onPress, label, secondary = false, disabled = false}: {
  title: string;
  icon: string;
  onPress: () => void;
  label?: string;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({pressed}) => [
        styles.action,
        secondary && styles.secondary,
        disabled && styles.disabledAction,
        pressed && styles.dimmed,
      ]}>
      <Ionicons name={icon} size={18} color={secondary ? PINK : INK} />
      <Text style={[styles.actionText, secondary && styles.secondaryText]}>{title}</Text>
    </Pressable>
  );
}

function HudButton({icon, label, onPress, marked = false, caption, primary = false}: {
  icon: string;
  label: string;
  onPress: () => void;
  marked?: boolean;
  caption?: string;
  primary?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({pressed}) => [hudControls.button, styles.iconButton, caption && styles.captionButton, marked && hudControls.selected,
        primary && styles.primaryControl,
        pressed && styles.dimmed]}>
      <Ionicons name={icon} size={22} color={HUD_WHITE} />
      {caption && <Text style={styles.buttonCaption}>{caption}</Text>}
    </Pressable>
  );
}

function RifleTrigger({trigger, orbit, pitch, tap}: {trigger: SharedValue<{held: boolean; id: number}>; orbit: SharedValue<number>; pitch: SharedValue<number>; tap: () => void}) {
  const gesture = useMemo(() => Gesture.Pan().minDistance(0).maxPointers(1).shouldCancelWhenOutside(false)
    .onBegin(() => {trigger.value = {held: true, id: trigger.value.id + 1};})
    .onChange(({changeX, changeY}) => {
      const angle = orbit.value - changeX * 0.008;
      orbit.value = Math.atan2(Math.sin(angle), Math.cos(angle));
      pitch.value = Math.max(-1.03, Math.min(0.96, pitch.value - changeY * 0.009));
    })
    .onFinalize(() => {trigger.value = {held: false, id: trigger.value.id};}), [trigger, orbit, pitch]);
  const pressed = useAnimatedStyle(() => ({opacity: trigger.value.held ? 0.72 : 1}), [trigger]);
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View accessible accessibilityRole="button" accessibilityLabel="Fire AK rifle. Hold for automatic fire."
        accessibilityActions={[{name: 'activate'}]} onAccessibilityAction={tap}
        style={[hudControls.button, styles.captionButton, styles.primaryControl, hudControls.selected, pressed]}>
        <Ionicons name="locate" size={28} color={HUD_WHITE} />
        <Text style={styles.buttonCaption}>Fire</Text>
      </Animated.View>
    </GestureDetector>
  );
}

function loadProgress() {
  let graphics: Progress['graphics'] = 'balanced';
  try {
    graphics = defaultGraphics(DeviceInfo.isLowRamDevice(), DeviceInfo.getTotalMemorySync());
  } catch { /* Use balanced graphics if device information is unavailable. */ }
  let progress: Progress;
  try {
    progress = readProgress(graphics);
  } catch {
    return {progress: {...initialProgress, graphics}, location: null, readable: false};
  }
  try {
    return {progress, location: readLocation(), readable: true};
  } catch {
    return {progress, location: null, readable: true};
  }
}

export default function OpenCityGame() {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const [loaded] = useState(loadProgress);
  const [progressStore] = useState(() => createProgressStore(loaded.progress));
  const progress = useStore(progressStore, useShallow(selectDisplayedProgress));
  const getProgress = progressStore.getState;
  const [saveError, setSaveError] = useState(!loaded.readable);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [hud, setHud] = useState<GameHud | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [loadFailed, setLoadFailed] = useState(false);
  const [assetsLoaded, setAssetsLoaded] = useState(0);
  const [session, setSession] = useState<OpenCitySession>('boot');
  const [sceneReady, setSceneReady] = useState(false);
  const [frameStatsEnabled, setFrameStatsEnabled] = useState(true);
  const [frameStats, setFrameStats] = useState<CityFrameStats | null>(null);
  const [landscapeReady, setLandscapeReady] = useState(false);
  const [running, setRunning] = useState(false);
  const [weapon, setWeapon] = useState<Weapon>('fists');
  const [sceneKey, setSceneKey] = useState(0);
  const [cue, setCue] = useState<CueEvent | null>(null);
  const [waypoint, setWaypoint] = useState<Waypoint | null>(null);
  const [shopTab, setShopTab] = useState<ShopTab>('Earn coins');
  const [briefing, setBriefing] = useState<MissionId | null>(null);
  const [notice, setNotice] = useState('');
  const [pendingAd, setPendingAd] = useState<{day: string; id: string} | null>(null);
  const cueId = useRef(0);
  const lastHud = useRef<GameHud | null>(null);
  const sessionRef = useRef<OpenCitySession>('boot');
  const sceneAttempt = useRef(0);
  const lastLocationSave = useRef(0);
  const handledAttempt = useRef(0);
  const jobSerial = useRef(loaded.progress.activeJob ? 1 : 0);
  const vehicleSerial = useRef(0);
  const focusedRef = useRef(false);
  const overlayRef = useRef<Overlay>(null);
  const walletBack = useRef<'pause' | null>(null);
  const actionId = useRef(0);
  const mapView = useRef<MapViewport | null>(null);

  const paused = useSharedValue(true);
  const interaction = useSharedValue(0);
  const harborInteraction = useSharedValue(0);
  const jobCommand = useSharedValue<JobCommand>(loaded.progress.activeJob
    ? {...loaded.progress.activeJob, serial: 1, resume: true}
    : {serial: 0, id: null, attempt: 0, checkpoint: 0, remaining: 0});
  const vehicleCommand = useSharedValue('');
  const availableJobs = useSharedValue<MissionId[]>(MISSION_IDS.filter(id => missionUnlocked(id, loaded.progress.completed)));
  const engineLevel = useSharedValue(loaded.progress.engineLevel);
  const streetAction = useSharedValue<StreetAction>({id: 0, kind: 'jump', weapon: 'fists'});
  const equippedWeapon = useSharedValue<Weapon>('fists');
  const joystick = useUIValue({x: 0, y: 0});
  const gas = useUIValue(0);
  const brake = useUIValue(0);
  const steerLeft = useUIValue(0);
  const steerRight = useUIValue(0);
  const climb = useUIValue(0);
  const nitroRequest = useUIValue(0);
  const activateNitro = useCallback(() => {nitroRequest.value += 1;}, [nitroRequest]);
  const descend = useUIValue(0);
  const trigger = useUIValue({held: false, id: 0});
  const orbit = useUIValue(0);
  const pitch = useUIValue(0);
  const autoRun = useUIValue(false);
  const changeSession = useCallback((next: OpenCitySession) => {
    sessionRef.current = next;
    setSession(next);
  }, []);
  const showLobby = useCallback(() => {
    if (sessionRef.current === 'boot') changeSession('lobby');
  }, [changeSession]);
  const startCity = useCallback(() => {
    if (sessionRef.current !== 'lobby') return;
    changeSession('loading');
  }, [changeSession]);
  const resetLoading = useCallback((next: 'lobby' | 'loading') => {
    const attempt = ++sceneAttempt.current;
    lastHud.current = null;
    setHud(null);
    setSceneReady(false);
    setAssetsLoaded(0);
    setLoadFailed(false);
    setSceneKey(attempt);
    changeSession(next);
  }, [changeSession]);
  const finishIntro = useCallback(() => {
    if (sessionRef.current !== 'loading' || !focusedRef.current || AppState.currentState !== 'active') return;
    changeSession('playing');
    paused.value = overlayRef.current !== null;
  }, [changeSession, paused]);
  const introDone = session === 'playing';
  const emitCue = useCallback((type: AudioCue) => {
    cueId.current += 1;
    setCue({type, id: cueId.current});
  }, []);
  const rememberMapView = useCallback((viewport: MapViewport) => {mapView.current = viewport;}, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4200);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    availableJobs.value = MISSION_IDS.filter(id => missionUnlocked(id, progress.completed));
  }, [availableJobs, progress.completed]);

  useEffect(() => {
    engineLevel.value = progress.engineLevel;
  }, [engineLevel, progress.engineLevel]);

  useEffect(() => {
    if (!loaded.readable) return;
    const subscription = progressStore.watch();
    return () => subscription.remove();
  }, [loaded.readable, progressStore]);

  const clearControls = useCallback(() => {
    joystick.value = {x: 0, y: 0};
    gas.value = 0;
    brake.value = 0;
    steerLeft.value = 0;
    steerRight.value = 0;
    climb.value = 0;
    descend.value = 0;
    trigger.value = {held: false, id: trigger.value.id};
    autoRun.value = false;
    setRunning(false);
  }, [joystick, gas, brake, steerLeft, steerRight, climb, descend, trigger, autoRun]);

  const persistLocation = useCallback((snapshot: GameHud | null) => {
    if (!loaded.readable || !snapshot) return;
    if (isPlane(snapshot.vehicle) && !snapshot.walking) return;
    const drivingOwned = !snapshot.walking && snapshot.personalVehicle && getProgress().owned.includes(snapshot.vehicle);
    // Mission loaners can be restored while their mission is active.
    const drivingLoaner = !snapshot.walking && snapshot.mission === 'running' &&
      snapshot.missionId !== null && CAMPAIGN[snapshot.missionId].loaner === snapshot.vehicle;
    try {
      saveLocation({x: snapshot.x, z: snapshot.z, yaw: snapshot.yaw, walking: !drivingOwned && !drivingLoaner,
        vehicle: isPlane(snapshot.vehicle) ? 'ferrari' : snapshot.vehicle,
        altitude: snapshot.walking || drivingOwned || drivingLoaner ? snapshot.altitude : 0});
      lastLocationSave.current = Date.now();
    } catch { setSaveError(true); }
  }, [getProgress, loaded.readable]);
  const stopAutoRun = useCallback(() => setRunning(false), []);

  const showOverlay = useCallback((next: Overlay) => {
    overlayRef.current = next;
    paused.value = sessionRef.current !== 'playing' || !focusedRef.current || next !== null || AppState.currentState !== 'active';
    clearControls();
    setOverlay(next);
  }, [paused, clearControls]);

  function openWallet(from: 'pause' | null) {
    walletBack.current = from;
    showOverlay('wallet');
  }

  useLayoutEffect(() => {
    Orientation.lockToLandscape();
  }, []);

  useFocusEffect(useCallback(() => {
    focusedRef.current = true;
    paused.value = sessionRef.current !== 'playing' || overlayRef.current !== null || AppState.currentState !== 'active';
    Orientation.lockToLandscape();
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sessionRef.current === 'loading') {
        resetLoading('lobby');
        return true;
      }
      if (sessionRef.current !== 'playing') {
        navigation.goBack();
        return true;
      }
      switch (overlayRef.current) {
        case 'pause':
        case 'map':
        case 'briefing':
        case 'arcade':
          showOverlay(null);
          break;
        case 'wallet':
          showOverlay(walletBack.current);
          break;
        case 'result':
          break;
        default:
          showOverlay('pause');
      }
      return true;
    });
    return () => {
      if (sessionRef.current === 'playing') persistLocation(lastHud.current);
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
  }, [paused, clearControls, showOverlay, navigation, persistLocation, resetLoading]));

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      const foreground = state === 'active';
      setActive(foreground);
      if (foreground && focusedRef.current) Orientation.lockToLandscape();
      paused.value = sessionRef.current !== 'playing' || !foreground || !focusedRef.current || overlayRef.current !== null;
      if (!foreground) {
        if (sessionRef.current === 'playing') persistLocation(lastHud.current);
        clearControls();
      }
    });
    return () => sub.remove();
  }, [paused, clearControls, persistLocation]);

  useEffect(() => {
    if (session !== 'loading' || sceneReady || loadFailed || !active || !focused || !landscapeReady) {
      return;
    }
    const timer = setTimeout(() => setLoadFailed(true), 45_000);
    return () => clearTimeout(timer);
  }, [active, assetsLoaded, focused, landscapeReady, loadFailed, sceneKey, sceneReady, session]);

  const commit = useCallback((next: Progress) => {
    if (!loaded.readable) {
      return false;
    }
    try {
      progressStore.save(next);
      setSaveError(false);
      return true;
    } catch {
      setSaveError(true);
      return false;
    }
  }, [loaded.readable, progressStore]);

  const grantAd = useCallback((day: string, id: string) => {
    try {
      // A reward callback can arrive after leaving the wallet or reopening the game.
      const current = readProgress(getProgress().graphics);
      const next = creditRewardedAd(current, day, id);
      if (next === current) {
        setPendingAd(null);
        return;
      }
      if (commit(next)) {
        setPendingAd(null);
        setNotice('+' + AD_COINS + ' coins added');
        return;
      }
    } catch {
      setSaveError(true);
    }
    setPendingAd({day, id});
  }, [commit, getProgress]);
  const recordArcade = useCallback((score: number) => {
    const current = getProgress();
    if (score > current.arcadeBest) commit({...current, arcadeBest: score});
  }, [commit, getProgress]);
  const adsUsed = progress.adDay === rewardDay() ? progress.adCount : 0;
  const ad = useCoinReward(overlay === 'wallet' && adsUsed < AD_DAILY_LIMIT && !pendingAd, grantAd);

  const onHud = useCallback((next: GameHud) => {
    if (!focusedRef.current || sceneAttempt.current !== sceneKey || sessionRef.current === 'lobby') {
      return;
    }
    const previous = lastHud.current;
    lastHud.current = next;
    if (sessionRef.current === 'playing' && Date.now() - lastLocationSave.current >= 5000) persistLocation(next);
    if (!previous || previous.walking !== next.walking || previous.canInteract !== next.canInteract || previous.bikePickup !== next.bikePickup
      || previous.exitRequested !== next.exitRequested || previous.exitBlocked !== next.exitBlocked
      || previous.attempt !== next.attempt || previous.mission !== next.mission
      || previous.checkpoint !== next.checkpoint || Math.ceil(previous.remaining) !== Math.ceil(next.remaining)
      || Math.round(previous.x * 2) !== Math.round(next.x * 2) || Math.round(previous.z * 2) !== Math.round(next.z * 2)
      || Math.round(previous.carX * 2) !== Math.round(next.carX * 2) || Math.round(previous.carZ * 2) !== Math.round(next.carZ * 2)
      || Math.round(previous.yaw * 10) !== Math.round(next.yaw * 10)
      || Math.round(Math.abs(previous.speed) * 3.6) !== Math.round(Math.abs(next.speed) * 3.6)
      || Math.round(previous.pace * 8) !== Math.round(next.pace * 8)
      || previous.steps !== next.steps || previous.nitro !== next.nitro || previous.boosting !== next.boosting
      || previous.nitroSeconds !== next.nitroSeconds
      || previous.swimming !== next.swimming || previous.hit !== next.hit || previous.knockdown !== next.knockdown
      || previous.streetSoundId !== next.streetSoundId || previous.harborStage !== next.harborStage
      || previous.harborAction !== next.harborAction || previous.insideMall !== next.insideMall || previous.upperFloor !== next.upperFloor ||
      previous.districtMallLevel !== next.districtMallLevel
      || previous.nearbyMission !== next.nearbyMission || previous.objectiveAction !== next.objectiveAction
      || previous.missionId !== next.missionId || previous.vehicle !== next.vehicle || previous.vehicleLabel !== next.vehicleLabel
      || previous.personalParking?.x !== next.personalParking?.x || previous.personalParking?.z !== next.personalParking?.z
      || previous.health !== next.health || previous.hurt !== next.hurt || previous.activity !== next.activity
      || previous.bikeCharge !== next.bikeCharge || previous.bikeSteering !== next.bikeSteering
      || previous.altitude !== next.altitude) {
      setHud(next);
    }
    if (previous && previous.walking !== next.walking && previous.attempt === next.attempt) {
      emitCue('door');
      if (!next.walking && next.vehicleLabel === 'Flight Trainer') setNotice('Hold Rise to lift off. Use Go to fly forward.');
      if (!next.walking && isPlane(next.vehicle)) setNotice('Hold Go on the runway, then hold Rise to take off.');
    }
    if (previous && next.streetSoundId !== previous.streetSoundId) emitCue(next.streetSound);
    if (previous && next.recovered !== previous.recovered) {
      clearControls();
      setNotice('Recovered at Marina Dispatch');
    }
    if (previous && next.roadRecoveries !== previous.roadRecoveries) {
      clearControls();
      setNotice('Vehicle moved to a clear spot');
    }
    if (next.insideMall && !previous?.insideMall) {
      setWaypoint(current => current?.id === 'galleria' || current?.id === 'parking' ? null : current);
    }
    if (next.dispatchSerial && next.dispatchSerial === vehicleSerial.current && next.dispatchSerial !== previous?.dispatchSerial) {
      if (next.dispatchSucceeded) {
        const pickup = {vehicle: next.vehicle, x: next.carX, z: next.carZ, yaw: next.carYaw};
        commit({...getProgress(), pickup});
        const atWater = VEHICLES[next.vehicle].mode === 'boat';
        setWaypoint({...pickup, x: atWater ? (pickup.x < 100 ? 83 : 114) : pickup.x,
          id: 'delivery-vehicle', name: VEHICLES[next.vehicle].name + (atWater ? ' boarding' : ''), icon: 'car-outline'});
        setNotice(VEHICLES[next.vehicle].name + ' is ready for pickup');
      } else setNotice('No clear pickup point. Move to an open area or try another pad.');
    }
    if (!next.walking && previous?.walking) setWaypoint(current => current?.id === 'delivery-vehicle' ? null : current);
    if (next.swimming && !previous?.swimming) clearControls();
    const latest = getProgress();
    let updated = latest;
    const activeJob = latest.activeJob;
    const checkpointChanged = next.checkpoint !== previous?.checkpoint;
    if (activeJob && next.jobSerial === jobSerial.current && next.jobSerial !== previous?.jobSerial &&
      next.attempt !== activeJob.attempt) {
      const harborStage = activeJob.id === 'handoff' && latest.completed.includes('handoff') ? 'complete' : latest.harborStage;
      commit({...latest, activeJob: null, harborStage});
      setNotice('Move into the mission ring and try again.');
      return;
    }
    if (next.walking && previous?.walking === false && next.personalVehicle && previous.personalVehicle &&
      next.mission === 'ready' && latest.owned.includes(next.vehicle)) {
      updated = {...updated, pickup: {vehicle: next.vehicle, x: next.carX, z: next.carZ, yaw: next.carYaw}};
    }
    if (next.harborStage !== previous?.harborStage && (next.harborStage !== 'complete' || next.missionId !== 'handoff')) {
      const advanced = recordHarborProgress(updated, next.harborStage);
      if (previous && advanced !== updated) emitCue(next.harborStage === 'complete' ? 'result' : 'checkpoint');
      updated = advanced;
    }
    if (activeJob && next.attempt === activeJob.attempt && next.mission === 'running' && checkpointChanged) {
      updated = {...updated, activeJob: {...activeJob, checkpoint: next.checkpoint, remaining: next.remaining}};
      if (next.checkpoint > activeJob.checkpoint) emitCue('checkpoint');
    }
    if (next.missionId && (next.mission === 'delivered' || next.mission === 'expired') && next.attempt > handledAttempt.current) {
      handledAttempt.current = next.attempt;
      const id = next.missionId;
      const time = Math.max(0.1, Math.round((CAMPAIGN[id].seconds - next.remaining) * 10) / 10);
      const completed = next.mission === 'delivered';
      updated = completed ? finishJob(updated, id, next.attempt, time) : {...updated, activeJob: null};
      const paid = commit(updated) && completed;
      setResult({id, attempt: next.attempt, checkpoint: next.checkpoint, time, completed, paid, coins: updated.cash - latest.cash});
      if (completed) emitCue('result');
      showOverlay('result');
    } else if (updated !== latest) commit(updated);
  }, [sceneKey, commit, getProgress, showOverlay, emitCue, clearControls, persistLocation]);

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
    trigger.value = {held: false, id: trigger.value.id};
    equippedWeapon.value = next;
    setWeapon(next);
  }

  function beginJob(id: MissionId, checkpoint?: number) {
    const latest = getProgress();
    if (!missionUnlocked(id, latest.completed) || (checkpoint === undefined && lastHud.current?.nearbyMission !== id)) return;
    const attempt = Math.max(Date.now(), handledAttempt.current + 1, latest.lastSuccessfulAttempt + 1);
    const activeJob = {id, attempt, checkpoint: checkpoint ?? 0, remaining: CAMPAIGN[id].seconds};
    const harborStage = id === 'handoff' ? 'pickup' : latest.harborStage;
    if (!commit({...latest, activeJob, harborStage})) return;
    recenterCamera();
    jobCommand.value = {...activeJob, serial: ++jobSerial.current, resume: checkpoint !== undefined};
    setWaypoint(null);
    setResult(null);
    showOverlay(null);
  }

  function leaveJob(nextOverlay: Overlay = null) {
    const latest = getProgress();
    const harborStage = latest.activeJob?.id === 'handoff'
      ? latest.completed.includes('handoff') ? 'complete' : 'pickup'
      : latest.harborStage;
    if (latest.activeJob) {
      if (!commit({...latest, activeJob: null, harborStage})) return;
    }
    jobCommand.value = {id: null, serial: ++jobSerial.current, attempt: 0, checkpoint: 0, remaining: 0, harborStage};
    setResult(null);
    setWaypoint(null);
    showOverlay(nextOverlay);
  }

  function enterOrExit() {
    clearControls();
    recenterCamera();
    interaction.value += 1;
  }

  function retrySave() {
    if (result?.completed && commit(finishJob(getProgress(), result.id, result.attempt, result.time))) {
      setResult({...result, paid: true});
    }
  }

  function callVehicle(id: VehicleId) {
    const current = lastHud.current;
    const latest = getProgress();
    if (overlayRef.current !== 'wallet' || !latest.owned.includes(id) || current?.walking !== true || current.swimming ||
      current.mission === 'running' || latest.activeJob) return;
    // Send the serial and vehicle together so the render worklet reads a single snapshot.
    vehicleCommand.value = JSON.stringify({serial: ++vehicleSerial.current, vehicle: id, pad: -1} satisfies VehicleCommand);
    showOverlay(null);
  }

  function buyVehicle(id: VehicleId) {
    const latest = getProgress();
    const next = purchaseVehicle(latest, id);
    if (next !== latest && commit(next)) setNotice(VEHICLES[id].name + ' purchased');
  }

  function buyOrWearOutfit(id: OutfitId) {
    const latest = getProgress();
    if (latest.ownedOutfits.includes(id)) {
      const next = equipOutfit(latest, id);
      if (next !== latest && commit(next)) {
        setNotice('Wearing ' + OUTFITS[id].name);
        showOverlay(null);
      }
    } else {
      const next = purchaseOutfit(latest, id);
      if (next !== latest && commit(next)) setNotice(OUTFITS[id].name + ' purchased');
    }
  }

  function upgradeEngine() {
    const current = getProgress();
    const next = buyEngineUpgrade(current);
    if (next !== current && commit(next)) setNotice('Engine upgraded to level ' + next.engineLevel);
  }

  useGameAudio({
    driving: hud?.walking === false,
    vehicleMode: VEHICLES[hud?.vehicle ?? 'ferrari'].mode,
    bike: hud && isBike(hud.vehicle) ? hud.vehicle : null,
    boosting: hud?.boosting === true,
    speed: Math.round((hud?.speed ?? 0) * 2) / 2,
    pace: hud?.swimming ? 0 : Math.round((hud?.pace ?? 0) * 8) / 8,
    steps: hud?.steps ?? 0,
    paused: !introDone || overlay !== null || !active || !focused,
    muted: progress.muted,
    indoors: hud?.insideMall === true,
    x: hud?.x ?? 0,
    z: hud?.z ?? 0,
  }, cue);

  const steering = hud?.walking === false;
  const isDelivering = hud?.mission === 'running';
  const currentMission = hud?.missionId ? CAMPAIGN[hud.missionId] : null;
  const currentVehicle = VEHICLES[hud?.vehicle ?? 'ferrari'];
  const briefingMission = briefing && CAMPAIGN[briefing];
  const canCall = hud?.walking === true && !hud.swimming && !isDelivering && !progress.hasActiveJob;
  const showHud = hud && introDone && !overlay;
  const coinBalance = progress.cash.toLocaleString();
  const engineMaxed = progress.engineLevel >= MAX_ENGINE_LEVEL;
  const upgradeCost = enginePrice(progress.engineLevel);
  const kmh = Math.round(Math.abs(hud?.speed ?? 0) * 3.6);
  const harborStage = hud?.harborStage ?? loaded.progress.harborStage;
  const walking = hud?.walking !== false;
  const inside = hud?.insideMall === true || hud?.districtMallLevel != null;
  const planePickup = hud !== null && PLANE_LABELS.has(hud.vehicleLabel);
  const objective = currentMission?.objectives[hud?.checkpoint ?? 0];
  const missionPins = useMemo(() => MISSION_IDS.map(id => {
    const job = CAMPAIGN[id];
    return {...job.start, id, name: job.name, icon: job.icon, reward: job.reward,
      locked: !missionUnlocked(id, progress.completed), completed: progress.completed.includes(id),
      record: progress.records[id], medal: progress.medals.includes(id)};
  }), [progress.completed, progress.records, progress.medals]);
  const destination = useMemo(() => {
    if (waypoint) return waypoint;
    if (isDelivering && objective) return {...objective, id: 'checkpoint', name: objective.label, icon: 'flag-outline'};
    return harborWaypoint(harborStage, walking, inside);
  }, [objective, harborStage, inside, isDelivering, walking, waypoint]);
  const routePrecision = inside ? 2 : 9;
  const routeX = Math.round((hud?.x ?? city.spawn.x) / routePrecision);
  const routeZ = Math.round((hud?.z ?? city.spawn.z) / routePrecision);
  const directRoute = (isDelivering && (objective?.mode === 'air' || objective?.mode === 'boat')) ||
    (steering && currentVehicle.mode !== 'road');
  const route = useMemo(() => {
    if (!destination) return [];
    const origin = lastHud.current ?? {x: routeX * routePrecision, z: routeZ * routePrecision};
    if (directRoute) return [{x: origin.x, z: origin.z}, destination];
    return findStreetRoute(origin, destination, walking, inside);
  }, [destination, inside, directRoute, routeX, routeZ, routePrecision, walking]);
  const harborObjective = harborStage === 'pickup' ? 'Collect the parcel at Marina Dispatch' :
    harborStage === 'drive' ? (steering ? 'Park at Harbor Galleria' : 'Take the car to Harbor Galleria') :
      harborStage === 'handoff' ? (steering ? 'Exit at Galleria parking' : inside ? 'Deliver to the information desk' : 'Enter Harbor Galleria') : '';
  const activeObjective = isDelivering ? objective?.label ?? harborObjective :
    harborStage === 'drive' || harborStage === 'handoff' ? harborObjective : '';

  const onCityReady = useCallback(() => {
    if (sceneAttempt.current === sceneKey) setSceneReady(true);
  }, [sceneKey]);
  const onCityAssetsLoaded = useCallback((count: number) => {
    if (sceneAttempt.current === sceneKey) setAssetsLoaded(count);
  }, [sceneKey]);

  return (
    <GestureHandlerRootView style={styles.root} onLayout={({nativeEvent: {layout}}) =>
      setLandscapeReady(layout.width >= layout.height && layout.height > 0)}>
      {focused && <StatusBar hidden />}
      {(introDone || session === 'loading' && !loadFailed) && <GameScene
        key={`scene-${sceneKey}`}
        joystick={joystick}
        orbit={orbit}
        pitch={pitch}
        autoRun={autoRun}
        throttle={gas}
        brake={brake}
        steerLeft={steerLeft}
        steerRight={steerRight}
        climb={climb}
        nitroRequest={nitroRequest}
        descend={descend}
        trigger={trigger}
        paused={paused}
        interaction={interaction}
        jobCommand={jobCommand}
        vehicleCommand={vehicleCommand}
        availableJobs={availableJobs}
        initialPickup={loaded.progress.pickup}
        initialLocation={loaded.location}
        allowSavedVehicle={!!loaded.location && loaded.progress.owned.includes(loaded.location.vehicle)}
        engineLevel={engineLevel}
        streetAction={streetAction}
        equippedWeapon={equippedWeapon}
        equippedOutfit={progress.equippedOutfit}
        harborInteraction={harborInteraction}
        resumeHarborStage={loaded.progress.harborStage}
        performanceMode={progress.graphics === 'performance'}
        renderingEnabled={active && focused && landscapeReady}
        onHud={onHud}
        onReady={onCityReady}
        frameStatsEnabled={frameStatsEnabled}
        onFrameStats={setFrameStats}
        onAssetsLoaded={onCityAssetsLoaded}
      />}

      {showHud && frameStatsEnabled && (
        <View pointerEvents="none" style={styles.frameStats}>
          <Text style={styles.frameStatsText}>{frameStats
            ? `${frameStats.fps.toFixed(1)} callbacks/s | p95 ${frameStats.p95.toFixed(1)} ms | p99 ${frameStats.p99.toFixed(1)} ms
CPU prep ${frameStats.cpu.toFixed(1)} ms | slow frames ${frameStats.overBudget}/120`
            : 'Measuring frame pacing...'}</Text>
        </View>
      )}
      {showHud && (
        <>
          {hud.hurt && <View pointerEvents="none" style={styles.damageEdge} />}
          <GameControls joystick={joystick} autoRun={autoRun} stopAutoRun={stopAutoRun} orbit={orbit} pitch={pitch} throttle={gas}
            brake={brake} steerLeft={steerLeft} steerRight={steerRight} climb={climb} activateNitro={activateNitro}
            nitroSeconds={hud.nitroSeconds} nitro={hud.nitro} nitroReady={hud.nitro === 1 && hud.nitroSeconds === 0 && !hud.exitRequested}
            descend={descend} vehicleMode={currentVehicle.mode} ridingBike={!hud.walking && isBike(hud.vehicle)} walking={hud.walking} />
          <View style={styles.hud} pointerEvents="box-none">
            <View style={styles.instrumentColumn} pointerEvents="box-none">
              <View style={styles.statusRow} pointerEvents="box-none">
                {hud.walking && <View style={styles.vitals} accessible accessibilityLabel={'Health ' + hud.health}>
                  <Ionicons name="heart" size={15} color={hud.health <= 28 ? '#ffc0ad' : MINT} />
                  <View style={styles.healthTrack}>
                    <View style={[styles.healthFill, {width: `${hud.health / 2}%`}, hud.health <= 28 && styles.healthLow]} />
                  </View>
                  <Text style={styles.healthNumber}>{hud.health}</Text>
                </View>}
                <Pressable accessibilityRole="button" accessibilityLabel={`${coinBalance} coins. Open coin wallet`} hitSlop={5}
                  onPress={() => openWallet(null)} style={({pressed}) => [hudControls.button, styles.coinButton, pressed && styles.dimmed]}>
                  <Ionicons name="cash-outline" size={16} color={HUD_WHITE} />
                  <Text numberOfLines={1} adjustsFontSizeToFit style={styles.coinText}>{coinBalance}</Text>
                </Pressable>
              </View>
              {activeObjective !== '' && (
                <View style={styles.instrument}>
                  <Ionicons name="flag" color={MINT} size={15} />
                  <Text style={styles.instrumentText}>{activeObjective}
                    {isDelivering && !!currentMission?.seconds ? '  /  ' + Math.ceil(hud.remaining) + 's' : ''}</Text>
                </View>
              )}
              {isDelivering && <HudButton icon="close-circle-outline" label="Cancel mission" caption="Cancel" onPress={() => leaveJob()} />}
              {!!notice && <Text style={styles.instrumentText}>{notice}</Text>}
              {hud.districtMallLevel !== null && (
                <Text style={styles.instrumentText}>Skyline Mall · {hud.districtMallLevel + 1} · {MALL_FLOORS[hud.districtMallLevel]}</Text>
              )}
              {steering && isBike(hud.vehicle) && <BikeHud speed={hud.speed} />}
              {steering && currentVehicle.mode === 'road' && !isBike(hud.vehicle) && (
                <HudButton icon="volume-high-outline" label="Sound horn" onPress={() => emitCue('horn')} />
              )}
              {steering && currentVehicle.mode !== 'road' && (
                <View style={[hudControls.button, styles.speedometer]} accessible accessibilityLabel={`${kmh} kilometers per hour`}>
                  <Text style={styles.speed}>{kmh}</Text>
                  <Text style={styles.speedUnits}>km/h</Text>
                  {currentVehicle.mode === 'air' && <Text style={styles.speedUnits}>{Math.round(hud.altitude)} m</Text>}
                </View>
              )}
              {steering && hud.canInteract && <HudButton icon={hud.exitRequested ? 'close' : 'exit-outline'}
                label={hud.exitRequested ? 'Cancel exit' : 'Exit ' + hud.vehicleLabel}
                caption={hud.exitRequested ? 'Cancel' : 'Exit'} onPress={enterOrExit} />}
              {(hud.exitRequested || hud.exitBlocked) && (
                <Text style={styles.instrumentText}>{hud.exitRequested ? 'Stopping…' : 'Move to a clear spot to exit'}</Text>
              )}
            </View>
            <View style={styles.mapControls} pointerEvents="box-none">
              <HudButton icon="pause" label="Pause Open City" onPress={() => showOverlay('pause')} />
              <View style={styles.mapColumn} pointerEvents="box-none">
                <Minimap hud={hud} destination={destination} path={route} missions={missionPins} open={() => showOverlay('map')} />
                {hud.walking && !hud.swimming && !inside && <View style={styles.loadout} pointerEvents="box-none">
                  {WEAPONS.map(slot => (
                    <Pressable key={slot} accessibilityRole="button" accessibilityState={{selected: slot === weapon}}
                      accessibilityLabel={`Equip ${weaponInfo[slot].label}`} onPress={() => equipWeapon(slot)}
                      style={({pressed}) => [hudControls.button, styles.slot, slot === weapon && hudControls.selected, pressed && styles.dimmed]}>
                      <Ionicons name={WEAPON_ICON[slot]} size={17} color={HUD_WHITE} />
                    </Pressable>
                  ))}
                </View>}
              </View>
            </View>
          </View>
          {hud.walking && !hud.swimming && !inside && (weapon !== 'fists' || hud.hit) && (
            <View pointerEvents="none" style={styles.reticle}>
              {hud.hit ? <Ionicons name="close" size={20} color={hud.knockdown ? MINT : PINK} /> : (
                <>
                  <View style={[styles.reticleVertical, styles.reticleTop]} />
                  <View style={[styles.reticleVertical, styles.reticleBottom]} />
                  <View style={[styles.reticleHorizontal, styles.reticleLeft]} />
                  <View style={[styles.reticleHorizontal, styles.reticleRight]} />
                  <View style={styles.reticleDot} />
                </>
              )}
            </View>
          )}
          {hud.canInteract && !steering && (
            <View style={[styles.vehicleAction, planePickup && styles.planeAction]} pointerEvents="box-none">
              <HudButton icon={planePickup ? 'airplane-outline' : hud.bikePickup ? 'bicycle-outline' : 'enter-outline'}
                label={(planePickup ? 'Board ' : hud.bikePickup === 'take' ? 'Take ' : hud.bikePickup ? 'Ride ' : 'Enter ') + hud.vehicleLabel}
                onPress={enterOrExit} marked
                caption={hud.bikePickup === 'take' ? 'Take' : hud.bikePickup ? 'Ride' :
                  hud.vehicleLabel === 'Flight Trainer' || planePickup ? 'Board' : undefined} />
            </View>
          )}
          {(hud.harborAction !== 'none' || hud.objectiveAction) && (
            <View style={styles.harborAction} pointerEvents="box-none">
              <HudButton icon={hud.harborAction === 'pickup' ? 'cube-outline' : 'checkmark-circle-outline'}
                label={objective?.label ?? (hud.harborAction === 'pickup' ? 'Collect harbor parcel' : 'Complete harbor handoff')}
                caption={hud.objectiveAction ? 'Interact' : hud.harborAction === 'pickup' ? 'Collect' : 'Deliver'}
                onPress={() => {
                  setWaypoint(null);
                  harborInteraction.value += 1;
                }} marked />
            </View>
          )}
          {hud.nearbyMission && !isDelivering && hud.harborAction === 'none' && (
            <View style={styles.harborAction} pointerEvents="box-none">
              <HudButton icon={CAMPAIGN[hud.nearbyMission].icon} label={'Open briefing for ' + CAMPAIGN[hud.nearbyMission].name}
                caption="Mission" onPress={() => {setBriefing(hud.nearbyMission); showOverlay('briefing');}} marked />
            </View>
          )}
          {!!hud.activity && hud.harborAction === 'none' && !hud.objectiveAction && (
            <View style={styles.harborAction} pointerEvents="box-none">
              {hud.activity === 'arcade'
                ? <HudButton icon="game-controller-outline" label="Play Wave Arcade" caption="Arcade"
                  onPress={() => showOverlay('arcade')} marked />
                : hud.activity === 'boutique'
                ? <HudButton icon="shirt-outline" label="Browse outfits" caption="Browse"
                  onPress={() => {setShopTab('Outfits'); openWallet(null);}} marked />
                : <HudButton icon="cafe-outline" label="Rest at the cafe" caption="Rest"
                  onPress={() => {sendStreetAction('rest'); setNotice('Rested at the cafe');}} marked />}
            </View>
          )}
          {hud.walking && !hud.swimming && (
            <>
              <View style={styles.runControl} pointerEvents="box-none">
                <HudButton icon={running ? 'stop' : 'walk'} caption={running ? 'Stop' : 'Run'}
                  label={running ? 'Stop continuous run' : 'Start continuous run'} onPress={toggleRun} marked={running} />
              </View>
              <View style={styles.streetControls} pointerEvents="box-none">
                <View style={styles.streetAction} pointerEvents="box-none">
                  {!inside && (weapon === 'gun' ? <RifleTrigger trigger={trigger} orbit={orbit} pitch={pitch} tap={() => sendStreetAction('attack')} /> :
                    <HudButton icon={WEAPON_ICON.fists} label="Punch" caption="Punch" onPress={() => sendStreetAction('attack')} marked primary />)}
                </View>
              </View>
            </>
          )}
        </>
      )}

      {!introDone && (
        <CityLoading
          phase={session}
          assets={assetsLoaded}
          ready={sceneReady && active && focused}
          failed={loadFailed}
          continuing={Boolean(loaded.location || loaded.progress.activeJob)}
          onLobbyReady={showLobby}
          play={startCity}
          finish={finishIntro}
          back={() => session === 'loading' ? resetLoading('lobby') : navigation.goBack()}
          retry={() => resetLoading('loading')}
        />
      )}

      {overlay === 'map' && hud && <FullCityMap hud={hud} destination={destination} path={route}
        missions={missionPins} close={() => showOverlay(null)} select={setWaypoint}
        clear={waypoint ? () => setWaypoint(null) : undefined}
        savedView={mapView.current} remember={rememberMapView} />}
      {overlay === 'arcade' && <View style={styles.shade}>
        <ArcadeCabinet best={progress.arcadeBest} record={recordArcade} close={() => showOverlay(null)} />
      </View>}
      {overlay === 'wallet' && (
        <LinearGradient colors={['#30203c', '#17111f']} style={styles.walletScreen} accessibilityViewIsModal>
          <View style={styles.walletContent}>
            <View style={styles.panelHeader}>
              <HudButton icon="arrow-back" label="Close coin wallet" onPress={() => showOverlay(walletBack.current)} />
              <Text accessibilityRole="header" style={styles.panelTitle}>Coin wallet</Text>
              <View style={styles.walletBalance}>
                <Ionicons name="cash-outline" size={19} color={GOLD} />
                <Text style={styles.walletBalanceText}>{coinBalance} coins</Text>
              </View>
            </View>
            <View style={styles.walletTabs} accessibilityRole="tablist">
              {SHOP_TABS.map(tab => (
                <Pressable key={tab} accessibilityRole="tab" accessibilityState={{selected: shopTab === tab}}
                  onPress={() => setShopTab(tab)}
                  style={[styles.walletTab, shopTab === tab && styles.walletTabSelected]}>
                  <Text style={styles.walletTabLabel}>{tab}</Text>
                </Pressable>
              ))}
            </View>
            <ScrollView key={shopTab} contentContainerStyle={styles.walletScroll}>
              {shopTab === 'Earn coins' && <View style={styles.walletCard}>
                <Text accessibilityRole="header" style={styles.shopTitle}>Earn coins</Text>
                <Text style={styles.panelDetail}>{AD_COINS} coins per completed video · {adsUsed}/{AD_DAILY_LIMIT} today</Text>
                {pendingAd ? (
                  <Action icon="save-outline" title="Save earned coins" onPress={() => grantAd(pendingAd.day, pendingAd.id)} />
                ) : adsUsed >= AD_DAILY_LIMIT ? (
                  <Text style={styles.panelDetail}>Daily video limit reached</Text>
                ) : ad.status === 'unavailable' ? (
                  <Text style={styles.panelDetail}>Rewarded videos are unavailable.</Text>
                ) : (
                  <Action icon="film-outline" title={ad.status === 'ready' ? 'Watch video' : ad.status === 'retry' ? 'Load video' :
                    ad.status === 'playing' ? 'Video playing' : 'Loading video…'}
                    disabled={ad.status === 'loading' || ad.status === 'playing'} onPress={ad.watch} />
                )}
              </View>}
              {!!notice && <Text accessibilityLiveRegion="polite" style={styles.panelDetail}>{notice}</Text>}
              {saveError && <Text style={styles.error}>Local progress could not be saved.</Text>}
              {shopTab !== 'Earn coins' && <View style={styles.walletCatalog}>
                {shopTab !== 'Outfits' ? <>
                  {!canCall && <Text style={styles.panelDetail}>Call an owned vehicle while on foot in free roam.</Text>}
                  {shopTab === 'Bikes' && <Text style={styles.panelDetail}>Find bike parking at the Marina, South Wharf, and West Market on the city map.</Text>}
                  {SHOP_VEHICLES[shopTab].map(id => {
                    const vehicle = VEHICLES[id];
                    const owned = progress.owned.includes(id);
                    const locked = vehicle.unlock && !progress.completed.includes(vehicle.unlock);
                    const pickup = vehicle.mode === 'boat' ? 'Nearest dock' : vehicle.mode === 'air' ? 'Nearest clear helipad' : 'Nearby street pickup';
                    return (
                      <View key={id} style={[styles.shopRow, styles.catalogRow]}>
                        <Image source={VEHICLE_PREVIEWS[id]} resizeMode="contain" style={styles.catalogImage} />
                        <View style={styles.shopItemText}>
                          <Text style={styles.shopTitle}>{vehicle.name}</Text>
                          <Text style={styles.panelDetail}>{owned ? `Owned · ${pickup}` : vehicle.price + ' coins'}</Text>
                          {locked && vehicle.unlock && <Text style={styles.panelDetail}>Complete {CAMPAIGN[vehicle.unlock].name}</Text>}
                        </View>
                        {owned ? <Action icon="navigate-outline" title="Call" label={'Call ' + vehicle.name}
                          disabled={!canCall} onPress={() => callVehicle(id)} secondary />
                          : <Action icon={locked ? 'lock-closed-outline' : 'cart-outline'} title={locked ? 'Locked' : 'Buy'}
                            label={(locked ? 'Locked ' : 'Buy ') + vehicle.name}
                            disabled={Boolean(locked) || progress.cash < vehicle.price} onPress={() => buyVehicle(id)} />}
                      </View>
                    );
                  })}
                </> : OUTFIT_IDS.map(id => {
                    const outfit = OUTFITS[id];
                    const owned = progress.ownedOutfits.includes(id);
                    const equipped = progress.equippedOutfit === id;
                    return (
                      <View key={id} style={[styles.shopRow, styles.catalogRow]}>
                        <Image source={OUTFIT_PREVIEWS[id]} resizeMode="contain" style={styles.catalogImage} />
                        <View style={styles.shopItemText}>
                          <Text style={styles.shopTitle}>{outfit.name}</Text>
                          <Text style={styles.panelDetail}>{outfit.description}{owned ? '' : ' · ' + outfit.price + ' coins'}</Text>
                        </View>
                        <Action icon={owned ? 'shirt-outline' : 'cart-outline'} title={equipped ? 'Wearing' : owned ? 'Wear' : 'Buy'}
                          label={(equipped ? 'Wearing ' : owned ? 'Wear ' : 'Buy ') + outfit.name}
                          disabled={equipped || (!owned && progress.cash < outfit.price)} onPress={() => buyOrWearOutfit(id)} secondary={owned} />
                      </View>
                    );
                  })}
                {shopTab === 'Cars' && <>
                  <Text accessibilityRole="header" style={[styles.shopTitle, styles.upgradeTitle]}>Upgrades</Text>
                  <View style={styles.shopRow}>
                    <View style={styles.shopItemText}>
                      <Text style={styles.shopTitle}>Ferrari engine</Text>
                      <Text style={styles.panelDetail}>Level {progress.engineLevel}/{MAX_ENGINE_LEVEL}</Text>
                    </View>
                    <Action icon="speedometer-outline" title={engineMaxed ? 'Max level' : `Upgrade · ${upgradeCost} coins`}
                      disabled={engineMaxed || progress.cash < upgradeCost} onPress={upgradeEngine} />
                  </View>
                </>}
              </View>}
              {shopTab === 'Earn coins' && progress.history.length > 0 && <View>
                <Text accessibilityRole="header" style={styles.shopTitle}>Recent activity</Text>
                {progress.history.map(item => <View key={item.id} style={styles.shopRow}>
                  <Text style={styles.panelDetail}>{item.description}</Text>
                  <Text style={styles.balance}>{item.coins > 0 ? '+' : ''}{item.coins}</Text>
                </View>)}
              </View>}
            </ScrollView>
          </View>
        </LinearGradient>
      )}
      {overlay && overlay !== 'map' && overlay !== 'arcade' && overlay !== 'wallet' && (
        <View style={styles.shade} accessibilityViewIsModal>
          <LinearGradient colors={['#30203c', '#17111f']} style={styles.panel}>
            <View style={styles.panelHeader}>
              <View style={styles.panelAccent} />
              <Text accessibilityRole="header" style={styles.panelTitle}>
                {overlay === 'pause' ? 'Paused' :
                  overlay === 'briefing' ? briefingMission?.name : result?.completed ? 'Mission complete' : 'Time expired'}
              </Text>
            </View>
            {overlay === 'pause' && (
              <>
                <Action icon="play" title="Resume" onPress={() => showOverlay(null)} />
                <View style={styles.panelActions}>
                  <Action icon="pulse-outline" title={frameStatsEnabled ? 'Hide frame stats' : 'Show frame stats'}
                    onPress={() => {setFrameStats(null); setFrameStatsEnabled(value => !value);}} secondary />
                  <Action icon="flag-outline" title="Mission map" onPress={() => showOverlay('map')} secondary />
                  <Action icon="wallet-outline" title={coinBalance + ' coins'} onPress={() => openWallet('pause')} secondary />
                  <Action icon={progress.muted ? 'volume-mute' : 'volume-high'} title={progress.muted ? 'Sound off' : 'Sound on'}
                    onPress={() => commit({...getProgress(), muted: !progress.muted})} secondary />
                  <Action icon="speedometer-outline" title={progress.graphics === 'performance' ? 'Performance' : 'Balanced'}
                    onPress={() => commit({...getProgress(),
                      graphics: progress.graphics === 'performance' ? 'balanced' : 'performance'})} secondary />
                  {isDelivering && <Action icon="close-circle-outline" title="Abandon mission" onPress={() => leaveJob('pause')} secondary />}
                  <Action icon="exit-outline" title="Back to Games" onPress={() => navigation.goBack()} secondary />
                </View>
              </>
            )}
            {overlay === 'briefing' && briefing && briefingMission && (
              <>
                <Text style={styles.panelDetail}>{briefingMission.district}  /  {progress.completed.includes(briefing)
                  ? briefing === 'checkpoint' ? 35 : Math.round(briefingMission.reward / 4) : briefingMission.reward} coins
                  {briefingMission.seconds ? '  /  ' + briefingMission.seconds + 's' : ''}</Text>
                <Text style={styles.panelDetail}>{briefing === 'handoff' ? 'Take the dispatch parcel to the information desk at Harbor Galleria.' :
                  briefingMission.objectives.map(step => step.label).join(' • ')}</Text>
                {progress.medals.includes(briefing) && <Text style={styles.panelDetail}>Time medal earned</Text>}
                {briefingMission.loaner && <Text style={styles.panelDetail}>Mission vehicle supplied: {VEHICLES[briefingMission.loaner].name}</Text>}
                {briefingMission.loaner === 'helicopter' && <Text style={styles.panelDetail}>
                  Hold Rise to lift off. Steer with the left buttons, use Go to fly forward, then release Go and hold Down over a helipad.
                </Text>}
                <View style={styles.panelActions}>
                  <Action icon={briefingMission.icon} title="Start mission" onPress={() => beginJob(briefing)} />
                  <Action icon="arrow-back" title="Back" onPress={() => showOverlay(null)} secondary />
                </View>
              </>
            )}
            {overlay === 'result' && result && (
              <>
                <Text style={styles.panelDetail}>{CAMPAIGN[result.id].name}
                  {result.completed && result.paid ? '  /  +' + result.coins + ' coins' : ''}
                  {result.completed && CAMPAIGN[result.id].seconds ? '  /  ' + result.time.toFixed(1) + 's' : ''}</Text>
                {result.paid && progress.records[result.id] !== undefined && <Text style={styles.panelDetail}>
                  Best {progress.records[result.id]?.toFixed(1)}s{progress.medals.includes(result.id) ? '  /  Time medal earned' : ''}
                </Text>}
                <View style={styles.panelActions}>
                  {!result.completed && <Action icon="refresh" title="Retry checkpoint" onPress={() => beginJob(result.id, result.checkpoint)} />}
                  {result.completed && !result.paid
                    ? <Action icon="save-outline" title="Save reward" onPress={retrySave} />
                    : <Action icon="car-outline" title="Free roam" onPress={() => leaveJob()} />}
                  {(result.paid || !result.completed) && <Action icon="map-outline" title="Mission map" onPress={() => leaveJob('map')} secondary />}
                </View>
              </>
            )}
            {!!notice && <Text style={styles.panelDetail}>{notice}</Text>}
            {saveError && <Text style={styles.error}>Local progress could not be saved.</Text>}
          </LinearGradient>
        </View>
      )}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: '#314658'},
  frameStats: {position: 'absolute', alignSelf: 'center', top: 10, zIndex: 2, borderRadius: 8,
    backgroundColor: '#142226e8', paddingVertical: 5, paddingHorizontal: 10},
  frameStatsText: {color: WHITE, fontSize: 11, textAlign: 'center', fontVariant: ['tabular-nums']},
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
  statusRow: {minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6},
  vitals: {flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 8,
    borderRadius: 8, backgroundColor: '#10272bde', borderWidth: 1, borderColor: '#79c6b864'},
  coinButton: {width: 46, height: 46, borderRadius: 23, paddingHorizontal: 5},
  coinText: {color: HUD_WHITE, fontSize: 12, fontWeight: '900', fontVariant: ['tabular-nums']},
  healthTrack: {width: 78, height: 5, borderRadius: 3, overflow: 'hidden', backgroundColor: '#eafff62c'},
  healthFill: {height: '100%', backgroundColor: '#8ce9c6'},
  healthLow: {backgroundColor: '#ff876d'},
  healthNumber: {minWidth: 25, color: '#d9f8ee', fontSize: 10, fontWeight: '900', fontVariant: ['tabular-nums']},
  damageEdge: {...StyleSheet.absoluteFillObject, borderWidth: 5, borderColor: '#f6756659', borderRadius: 19},
  instrument: {flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, paddingHorizontal: 8,
    backgroundColor: '#21172cbb', borderLeftWidth: 2, borderLeftColor: MINT},
  instrumentText: {color: WHITE, fontSize: 12, fontWeight: '700'},
  speedometer: {width: 66, height: 66, borderRadius: 33},
  speed: {color: HUD_WHITE, fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'], includeFontPadding: false},
  speedUnits: {color: HUD_WHITE, fontSize: 10, fontWeight: '700', includeFontPadding: false},
  mapControls: {flexDirection: 'row', alignItems: 'flex-start', gap: 6},
  mapColumn: {gap: 6, alignItems: 'stretch'},
  iconButton: {width: 46, height: 46, borderRadius: 23},
  captionButton: {width: 58, height: 58, borderRadius: 29, gap: 2},
  primaryControl: {width: 70, height: 70, borderRadius: 35},
  buttonCaption: {fontSize: 10, fontWeight: '800', color: HUD_WHITE, textTransform: 'uppercase'},
  reticle: {position: 'absolute', left: '50%', top: '50%', width: 20, height: 20, marginLeft: -10, marginTop: -10, opacity: 0.88},
  reticleVertical: {position: 'absolute', left: 9, width: 2, height: 4, borderRadius: 1, backgroundColor: WHITE},
  reticleHorizontal: {position: 'absolute', top: 9, width: 4, height: 2, borderRadius: 1, backgroundColor: WHITE},
  reticleTop: {top: 1},
  reticleBottom: {bottom: 1},
  reticleLeft: {left: 1},
  reticleRight: {right: 1},
  reticleDot: {position: 'absolute', left: 9, top: 9, width: 2, height: 2, borderRadius: 1, backgroundColor: WHITE},
  vehicleAction: {position: 'absolute', bottom: 18, alignSelf: 'center'},
  planeAction: {bottom: 84},
  harborAction: {position: 'absolute', alignSelf: 'center', bottom: 76},
  runControl: {position: 'absolute', left: 100, bottom: 111},
  streetControls: {position: 'absolute', right: 22, bottom: 14, alignItems: 'flex-end', gap: 7},
  streetAction: {minHeight: 70},
  loadout: {flexDirection: 'row', alignSelf: 'flex-end', gap: 5},
  slot: {width: 38, height: 38, borderRadius: 19},
  action: {minHeight: 48, paddingHorizontal: 17, borderRadius: 10, backgroundColor: PINK, borderBottomWidth: 3,
    borderColor: '#c365a1', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9},
  secondary: {backgroundColor: '#3b2a49', borderColor: '#695071', borderWidth: 1, borderBottomWidth: 2},
  disabledAction: {opacity: 0.5},
  dimmed: {opacity: 0.70, transform: [{scale: 0.97}]},
  actionText: {color: INK, fontWeight: '900', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.55},
  secondaryText: {color: WHITE},
  shade: {...StyleSheet.absoluteFillObject, backgroundColor: '#100d1cbd', alignItems: 'center', justifyContent: 'center', padding: 12},
  walletScreen: {...StyleSheet.absoluteFillObject, alignItems: 'center', paddingHorizontal: 20, paddingTop: 10},
  walletContent: {flex: 1, width: '100%', maxWidth: 720, gap: 9},
  walletBalance: {marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 6},
  walletBalanceText: {color: GOLD, fontSize: 17, fontWeight: '900', fontVariant: ['tabular-nums']},
  walletScroll: {gap: 12, paddingBottom: 16},
  walletTabs: {flexDirection: 'row', flexWrap: 'wrap', gap: 6},
  walletTab: {paddingHorizontal: 12, minHeight: 38, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#695071'},
  walletTabSelected: {borderColor: PINK, backgroundColor: '#522f50'},
  walletTabLabel: {color: WHITE, fontSize: 12, fontWeight: '800'},
  walletCatalog: {gap: 6},
  upgradeTitle: {marginTop: 16},
  walletCard: {padding: 12, gap: 8, alignItems: 'flex-start', borderRadius: 12,
    borderWidth: 1, borderColor: '#695071', backgroundColor: '#251b32'},
  panel: {borderColor: '#bb81bd', borderWidth: 1, borderRadius: 16, padding: 15, width: '100%', maxWidth: 575,
    maxHeight: '100%', gap: 9},
  panelHeader: {flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 2},
  panelAccent: {width: 4, height: 25, borderRadius: 1, backgroundColor: MINT, transform: [{skewX: '-12deg'}]},
  panelTitle: {color: WHITE, fontSize: 31, fontWeight: '900', fontStyle: 'italic', letterSpacing: 0.5, textTransform: 'uppercase'},
  panelDetail: {color: '#e6d3e6', fontSize: 14},
  panelActions: {flexDirection: 'row', flexWrap: 'wrap', gap: 7},
  shopRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10,
    paddingVertical: 8, borderBottomColor: '#ffffff23', borderBottomWidth: 1},
  shopItemText: {flex: 1, gap: 3},
  shopTitle: {color: WHITE, fontSize: 14, fontWeight: '800'},
  catalogRow: {backgroundColor: '#251b32', borderRadius: 9, paddingHorizontal: 8, borderWidth: 1, borderColor: '#493752'},
  catalogImage: {width: 124, height: 82, borderRadius: 7, backgroundColor: '#1a1424'},
  balance: {color: MINT, marginLeft: 'auto', fontSize: 14, fontWeight: '900'},
  error: {color: '#ffc6ae', fontSize: 12},
});
