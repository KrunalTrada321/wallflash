import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Platform, StyleSheet} from 'react-native';
import {
  EnvironmentalLight, FilamentScene, FilamentView, Skybox, useConfigureAssetShadow, useEntityInScene,
  useFilamentContext, useLightEntity, useModel, useSyncSharedValue, useWorkletEffect,
  type Entity, type FilamentAsset, type Float3, type FrameInfo, type TransformManager,
} from 'react-native-filament';
import type {SharedValue} from 'react-native-reanimated';
import {useRunOnJS, useSharedValue, type ISharedValue} from 'react-native-worklets-core';
import {LEVEL, STEP, boarPose, createAdventure, resetAdventure, stepAdventure, applyInteraction,
  type Action, type Adventure, type Checkpoint, type Puzzle, type ResetCause} from './level';
import type {Outfit} from './save';

const ART = {
  yard: require('../../assets/game/escape-to-jungle/yard.glb'),
  river: require('../../assets/game/escape-to-jungle/riverworks.glb'),
  trail: require('../../assets/game/escape-to-jungle/trail.glb'),
  boar: require('../../assets/game/escape-to-jungle/boar.glb'),
  kingfisher: require('../../assets/game/escape-to-jungle/kingfisher.glb'),
  monkey: require('../../assets/game/escape-to-jungle/monkey.glb'),
  forest: require('../../assets/game/jungle-run/rainforest.glb'),
  distant: require('../../assets/game/jungle-run/rainforest-distance.glb'),
  waterfall: require('../../assets/game/jungle-run/waterfall.glb'),
  water: require('../../assets/game/jungle-run/river-water.glb'),
  crate: require('../../assets/game/jungle-run/block.glb'),
  root: require('../../assets/game/jungle-run/root.glb'),
  gate: require('../../assets/game/jungle-run/encounter-gate.glb'),
  stoneDeck: require('../../assets/game/jungle-run/stone-deck.glb'),
  indicator: require('../../assets/game/escape-to-jungle/indicator.glb'),
  coin: require('../../assets/game/jungle-run/coin.glb'),
};
const OUTFITS: Record<Outfit, number> = {
  ranger: require('../../assets/game/jungle-run/ranger.glb'),
  amber: require('../../assets/game/jungle-run/amber.glb'),
  river: require('../../assets/game/jungle-run/river.glb'),
  orchid: require('../../assets/game/jungle-run/orchid.glb'),
};
const SKY = {uri: 'jungle-run/rainforest-sky.ktx'};
const LIGHT = {uri: 'jungle-run/rainforest-ibl.ktx'};
const SKIN_CONFIG = {shouldReleaseSourceData: false};
const FOREST_COPIES = {instanceCount: 3};
const HINT_COPIES = {instanceCount: 2};
const COIN_COPIES = {instanceCount: LEVEL.coins.length};
const UP: Float3 = [0, 1, 0];
const PITCH: Float3 = [1, 0, 0];
const HIDDEN: Float3 = [0, -150, 0];
let nextScene = 0;
const FOREST_SITES: Float3[] = [[0, 0, 1], [0, 0, 28], [-3.7, 0, 54], [-2.8, 0, 81]];
const CHANNEL = [
  [[4.55, 35.4], [5.8, 37.45], [6, 41]],
  [[4.55, 35.4], [5, 32.6], [6.2, 30.2]],
  [[4.55, 35.4], [3.6, 39.1], [1.95, 40.15], [-.2, 40.62], [-2.4, 41.45], [-4.6, 42.05], [-5.6, 44.5]],
];

export type AdventureCommand = {id: number; kind: 'interact' | 'reset' | 'retry' | 'recenter'};
export type AdventureHud = {
  checkpoint: Checkpoint;
  action: Action | null;
  gripping: boolean;
  cause: ResetCause | null;
  resets: number;
  revision: number;
  crossing: 'clear' | 'warning' | 'occupied';
  waiting: boolean;
};
type Props = {
  start: Checkpoint & {attempt: string};
  outfit: Outfit;
  performance: boolean;
  reducedMotion: boolean;
  hintPuzzle: Puzzle | null;
  rendering: boolean;
  paused: ISharedValue<boolean>;
  move: SharedValue<{x: number; y: number}>;
  look: SharedValue<{yaw: number; pitch: number}>;
  command: ISharedValue<AdventureCommand>;
  onHud: (attempt: string, hud: AdventureHud) => void;
  onReady: (attempt: string) => void;
};

type FrameState = {
  run: Adventure; aspect: number; debt: number; drawDebt: number; published: number;
  handled: number; ready: boolean; cameraYaw: number; cameraPitch: number; focus: number; lastPose: number;
  inputYaw: number; inputPitch: number; targetYaw: number; targetPitch: number;
  gateY: number; bridgePitch: number; detentAngle: number; crankAngle: number; lastCrossing: string;
  lastAction: Action | null; lastGrip: number; lastWaiting: boolean; lastReset: number; stage: number;
  placed: boolean; placedRiver: boolean; placedTrail: boolean; flow: number;
};

function frameStates(): Map<string, FrameState> {
  'worklet';
  const runtime = globalThis as typeof globalThis & {escapeJungleFrames?: Map<string, FrameState>};
  return runtime.escapeJungleFrames ??= new Map();
}

function position(manager: TransformManager, entity: Entity, at: Float3, yaw = 0, scale?: Float3) {
  'worklet';
  manager.setEntityScale(entity, scale ?? [1, 1, 1], false);
  if (yaw) manager.setEntityRotation(entity, yaw, UP, true);
  manager.setEntityPosition(entity, at, true);
}

function useAsset(source: number, options?: {instanceCount?: number; shouldReleaseSourceData?: boolean}) {
  const model = useModel(source, options);
  return model.state === 'loaded' ? model.asset : null;
}

function RiverProps({set}: {set: (asset: FilamentAsset | null) => void}) {
  const asset = useAsset(ART.river);
  useEffect(() => { set(asset); return () => set(null); }, [asset, set]);
  return null;
}

function TrailProps({set}: {set: (assets: {trail: FilamentAsset; boar: FilamentAsset; monkey: FilamentAsset} | null) => void}) {
  const trail = useAsset(ART.trail);
  const boar = useAsset(ART.boar, SKIN_CONFIG);
  const monkey = useAsset(ART.monkey);
  useEffect(() => {
    if (trail && boar && monkey) set({trail, boar, monkey});
    return () => set(null);
  }, [trail, boar, monkey, set]);
  return null;
}

function SceneContent({start, outfit, performance, reducedMotion, hintPuzzle, rendering, paused, move, look, command, onHud, onReady}: Props) {
  const {engine, scene, view, camera, renderer, transformManager: manager, renderableManager,
    nameComponentManager, lightManager} = useFilamentContext();
  const sun = useLightEntity(lightManager, {type: 'directional', direction: [-.42, -.78, .46],
    intensity: 69_000, colorKelvin: 5400, castShadows: !performance});
  useEntityInScene(scene, sun);
  useWorkletEffect(() => {
    'worklet';
    engine.setAutomaticInstancingEnabled(true);
  });
  const yard = useAsset(ART.yard);
  const forest = useAsset(ART.forest);
  const distant = useAsset(ART.distant, FOREST_COPIES);
  const waterfall = useAsset(ART.waterfall);
  const water = useAsset(ART.water);
  const crate = useAsset(ART.crate);
  const root = useAsset(ART.root);
  const gate = useAsset(ART.gate);
  const deck = useAsset(ART.stoneDeck);
  const bird = useAsset(ART.kingfisher);
  const coinsAsset = useAsset(ART.coin, COIN_COPIES);
  const indicators = useAsset(ART.indicator, HINT_COPIES);
  const ranger = useAsset(OUTFITS[outfit], SKIN_CONFIG);
  useConfigureAssetShadow({renderableManager, asset: ranger ?? undefined, castShadow: !performance});
  useConfigureAssetShadow({renderableManager, asset: yard ?? undefined, receiveShadow: !performance});
  const [requestedStage, setRequestedStage] = useState(start.checkpoint);
  const [river, setRiver] = useState<FilamentAsset | null>(null);
  const [trail, setTrail] = useState<{trail: FilamentAsset; boar: FilamentAsset; monkey: FilamentAsset} | null>(null);
  useConfigureAssetShadow({renderableManager, asset: river ?? undefined, receiveShadow: !performance});
  useConfigureAssetShadow({renderableManager, asset: trail?.trail ?? undefined, receiveShadow: !performance});

  const model = useMemo(() => yard && forest && distant && waterfall && water && crate && root && gate && deck && bird && coinsAsset && indicators && ranger ? {
    plate: yard.getFirstEntityByName('plate')!,
    forest: forest.getRoot(), distant: distant.getAssetInstances().map(instance => instance.getRoot()),
    water: water.getRoot(), waterfall: waterfall.getRoot(), crate: crate.getRoot(), root: root.getRoot(),
    gate: gate.getRoot(), deck: deck.getRoot(), bird: bird.getRoot(),
    hints: indicators.getAssetInstances().map(instance => instance.getRoot()),
    coins: coinsAsset.getAssetInstances().map(instance => instance.getRoot()),
    ranger: ranger.getRoot(), animator: ranger.createAnimator(nameComponentManager),
  } : null, [yard, forest, distant, waterfall, water, crate, root, gate, deck, bird, coinsAsset, indicators, ranger, nameComponentManager]);
  const walkCycle = useMemo(() => {
    if (!model) return null;
    const count = model.animator.getAnimationCount();
    let clip = 0;
    for (let index = 0; index < count; index += 1) {
      if (model.animator.getAnimationName(index).toLowerCase() === 'walk') clip = index;
    }
    return {clip, duration: Math.max(.05, model.animator.getAnimationDuration(clip))};
  }, [model]);
  const riverParts = useMemo(() => river ? {
    bridge: river.getFirstEntityByName('bridge')!, disc: river.getFirstEntityByName('diverter')!,
    crank: river.getFirstEntityByName('crank')!, wheel: river.getFirstEntityByName('wheel')!,
    flow: [0, 1, 2].map(i => river.getFirstEntityByName('flow-' + i)!),
    bubbles: [0, 1, 2, 3, 4].map(i => river.getFirstEntityByName('bubble-' + i)!),
  } : null, [river]);
  const wildlife = useMemo(() => {
    if (!trail) return null;
    const animator = trail.boar.createAnimator(nameComponentManager);
    let idle = 0, walk = 0;
    for (let index = 0; index < animator.getAnimationCount(); index += 1) {
      const name = animator.getAnimationName(index).toLowerCase();
      if (name === 'idle') idle = index;
      if (name === 'walk') walk = index;
    }
    return {boar: trail.boar.getRoot(), monkey: trail.monkey.getRoot(), animator, idle, walk,
      idleTime: animator.getAnimationDuration(idle), walkTime: animator.getAnimationDuration(walk),
      leaves: trail.trail.getFirstEntityByName('crossing-leaves')!};
  }, [nameComponentManager, trail]);

  const stage = useRunOnJS(setRequestedStage, [setRequestedStage]);
  const publish = useRunOnJS(onHud, [onHud]);
  const ready = useRunOnJS(onReady, [onReady]);
  const [id] = useState(() => 'escape-' + ++nextScene);
  const attempt = start.attempt;
  const surfaceNew = useSharedValue(true);
  const movement = useSyncSharedValue(move);
  const cameraInput = useSyncSharedValue(look);
  useEffect(() => { surfaceNew.value = true; }, [rendering, surfaceNew]);
  const serializedStart = useMemo(() => JSON.stringify(start), [start]);
  useWorkletEffect(() => {
    'worklet';
    const checkpoint = JSON.parse(serializedStart) as Checkpoint;
    frameStates().set(id, {run: createAdventure(checkpoint), aspect: 0, debt: 0, drawDebt: 0, published: -1,
      handled: 0, ready: false, cameraYaw: 0, cameraPitch: 0, inputYaw: 0, inputPitch: 0,
      targetYaw: 0, targetPitch: 0, focus: 0, lastPose: -1, gateY: checkpoint.gate ? 3.05 : 0,
      bridgePitch: checkpoint.bridge ? 0 : -1.35, detentAngle: checkpoint.detent * Math.PI * 2 / 3,
      crankAngle: checkpoint.bridge ? Math.PI * 2 : 0, lastCrossing: '', lastAction: null, lastGrip: 0, lastWaiting: false,
      lastReset: 0, stage: checkpoint.checkpoint, placed: false, placedRiver: false, placedTrail: false, flow: -1});
    return () => {
      'worklet';
      frameStates().delete(id);
    };
  });

  const render = useCallback(({timeSinceLastFrame}: FrameInfo) => {
    'worklet';
    const state = frameStates().get(id);
    if (!state || !model || !walkCycle) return false;
    const aspect = view.getAspectRatio();
    if (!(aspect > 1)) return false;
    const changedSurface = surfaceNew.value;
    if (changedSurface) {
      surfaceNew.value = false;
      renderer.setClearContent(true);
      state.debt = 0;
      state.drawDebt = 0;
    }
    if (aspect !== state.aspect) {
      // The pinned Filament bridge requires the FOV axis even though its TypeScript declaration omits it.
      (camera as typeof camera & {
        setProjection(fov: number, aspectRatio: number, near: number, far: number, axis: 'vertical'): void;
      }).setProjection(48, aspect, .18, 104, 'vertical');
      state.aspect = aspect;
    }
    const stopped = paused.value;
    if (stopped && state.ready && !changedSurface) {
      state.debt = 0;
      return false;
    }
    const dt = stopped || changedSurface ? 0 : Math.min(.065, Math.max(0, timeSinceLastFrame || 0));
    const run = state.run;
    const input = cameraInput.value;
    const yawDelta = input.yaw - state.inputYaw;
    const pitchDelta = input.pitch - state.inputPitch;
    state.inputYaw = input.yaw;
    state.inputPitch = input.pitch;
    const nextYaw = state.targetYaw + yawDelta;
    state.targetYaw = Math.atan2(Math.sin(nextYaw), Math.cos(nextYaw));
    state.targetPitch = Math.max(-.32, Math.min(.43, state.targetPitch + pitchDelta));
    const request = command.value;
    if (!stopped && state.handled !== request.id) {
      state.handled = request.id;
      if (request.kind === 'retry') {
        resetAdventure(run, 'restart');
      } else if (request.kind === 'recenter') {
        state.targetYaw = run.heading;
        state.targetPitch = 0;
      } else applyInteraction(run, request.kind === 'reset');
    }
    const wantedStage = run.saved.bridge || run.z > 39 ? 2 : run.saved.gate || run.z > 14 ? 1 : 0;
    if (wantedStage > state.stage) {
      state.stage = wantedStage;
      stage(wantedStage);
    }
    const waiting = (!riverParts && run.z > 24.1) || (!wildlife && run.z > 55.4);
    const cameraYaw = state.cameraYaw;
    const stick = movement.value;
    const dx = waiting ? 0 : -stick.x * Math.cos(cameraYaw) + stick.y * Math.sin(cameraYaw);
    const dz = waiting ? 0 : stick.x * Math.sin(cameraYaw) + stick.y * Math.cos(cameraYaw);
    state.debt += dt;
    while (state.debt >= STEP) {
      state.debt -= STEP;
      stepAdventure(run, dx, dz);
    }
    const boar = boarPose(run.time);
    const crossing = run.z > 75 && run.z < 85 ? boar.warning ? 'warning' : boar.moving ? 'occupied' : 'clear' : 'clear';
    if (state.published !== run.revision || state.lastAction !== run.action || state.lastGrip !== run.grip || state.lastCrossing !== crossing ||
      state.lastWaiting !== waiting || state.lastReset !== run.resets) {
      if (state.lastReset !== run.resets) {
        state.targetYaw = state.cameraYaw = 0;
        state.targetPitch = state.cameraPitch = 0;
        state.focus = 0;
      }
      state.published = run.revision; state.lastAction = run.action; state.lastCrossing = crossing;
      state.lastWaiting = waiting; state.lastReset = run.resets; state.lastGrip = run.grip;
      publish(attempt, {checkpoint: {...run.saved, coins: [...run.saved.coins]},
        action: run.action, gripping: run.grip !== 0, cause: run.cause, resets: run.resets, revision: run.revision, crossing, waiting});
    }
    state.drawDebt += dt;
    if (performance && state.ready && !changedSurface && state.drawDebt < 1 / 32) return false;
    const drawStep = Math.min(.09, state.drawDebt);
    state.drawDebt = 0;
    manager.openLocalTransformTransaction();
    try {
      if (!state.placed) {
        position(manager, model.forest, FOREST_SITES[0], 0, [1.18, 1, 1.12]);
        for (let index = 0; index < model.distant.length; index += 1) {
          position(manager, model.distant[index], FOREST_SITES[index + 1], 0, [1.2, 1, 1.13]);
        }
        position(manager, model.water, [0, -.04, 45.8], 0, [1.15, .19, .41]);
        position(manager, model.waterfall, [8.5, -1.45, 51.2], -Math.PI / 2, [1.12, 1.1, 1.03]);
        position(manager, model.root, [LEVEL.root.x, -.045, LEVEL.root.z], 0, [1.34, .9, 1]);
        position(manager, model.deck, [5.65, .07, 18.1], .23, [1.08, .5, 2.5]);
        position(manager, model.bird, [6.11, 1.17, 58.2], -1.06, [.24, .24, .24]);
        state.placed = true;
      }
      state.gateY += ((run.saved.gate ? 3.13 : 0) - state.gateY) * Math.min(1, drawStep * 4.7);
      position(manager, model.gate, [LEVEL.gate.x, state.gateY, LEVEL.gate.z], 0, [2.38, 2.45, 1.65]);
      manager.setEntityPosition(model.plate, [LEVEL.crate.x, run.saved.gate ? -.095 : 0, LEVEL.crate.plate], false);
      position(manager, model.crate, [LEVEL.crate.x, 0, run.crateZ], Math.PI / 2, [1.02, 1.08, 1.02]);
      if (riverParts) {
        state.bridgePitch += ((run.saved.bridge ? 0 : -1.35) - state.bridgePitch) * Math.min(1, drawStep * 4.8);
        state.crankAngle += ((run.saved.bridge ? Math.PI * 2 : 0) - state.crankAngle) * Math.min(1, drawStep * 4.2);
        const angle = run.saved.detent * Math.PI * 2 / 3;
        const dif = angle - state.detentAngle;
        state.detentAngle += Math.atan2(Math.sin(dif), Math.cos(dif)) * Math.min(1, drawStep * 8);
        manager.setEntityRotation(riverParts.bridge, state.bridgePitch, PITCH, false);
        manager.setEntityPosition(riverParts.bridge, [0, 0, LEVEL.bridge.z0], true);
        position(manager, riverParts.disc, [LEVEL.diverter.x, 0, LEVEL.diverter.z], state.detentAngle);
        position(manager, riverParts.crank, [LEVEL.crank.x, .53, LEVEL.crank.z], state.crankAngle);
        manager.setEntityRotation(riverParts.wheel, run.saved.detent === 2 && !reducedMotion ? run.time * 1.8 : 0, [0, 0, 1], false);
        manager.setEntityPosition(riverParts.wheel, [-5.6, .94, 44.5], true);
        if (state.flow !== run.saved.detent || !state.placedRiver) {
          state.flow = run.saved.detent;
          for (let i = 0; i < riverParts.flow.length; i += 1) {
            manager.setEntityPosition(riverParts.flow[i], i === state.flow ? [0, 0, 0] : HIDDEN, false);
          }
          state.placedRiver = true;
        }
        const channel = CHANNEL[state.flow];
        for (let i = 0; i < riverParts.bubbles.length; i += 1) {
          const along = ((i * .23 + (reducedMotion ? 0 : run.time * .67)) % 1) * (channel.length - 1);
          const index = Math.floor(along);
          const first = channel[index], second = channel[index + 1];
          const t = along - index;
          manager.setEntityPosition(riverParts.bubbles[i],
            [first[0] + (second[0] - first[0]) * t, .17, first[1] + (second[1] - first[1]) * t], false);
        }
      }
      if (wildlife) {
        if (!state.placedTrail) {
          position(manager, wildlife.monkey, [8.13, 4.04, 96.07], -.56, [.46, .46, .46]);
          state.placedTrail = true;
        }
        if (run.z > 64 && run.z < 99) {
          position(manager, wildlife.boar, [boar.x, 0, boar.z], boar.heading, [1.43, 1.43, 1.43]);
          wildlife.animator.applyAnimation(boar.moving ? wildlife.walk : wildlife.idle,
            run.time % Math.max(.01, boar.moving ? wildlife.walkTime : wildlife.idleTime));
          wildlife.animator.updateBoneMatrices();
          position(manager, wildlife.leaves, [-7.82, .04, 81],
            boar.warning && !reducedMotion ? Math.sin(run.time * 29) * .22 : 0);
        }
      }
      for (let i = 0; i < LEVEL.coins.length; i += 1) {
        const coin = LEVEL.coins[i];
        const hidden = run.saved.coins.includes(coin.id);
        position(manager, model.coins[i], hidden ? HIDDEN
          : [coin.x, .63 + (reducedMotion ? 0 : Math.sin(run.time * 3 + i) * .09), coin.z],
        reducedMotion ? 0 : run.time * 1.7, [.67, .67, .67]);
      }
      const bob = reducedMotion ? 0 : .1 * Math.sin(run.time * 3);
      const yardHint = hintPuzzle === 'yard' && !run.saved.gate;
      const riverHint = hintPuzzle === 'river' && !run.saved.bridge && riverParts;
      const mechanism = run.saved.detent === 2 ? LEVEL.crank : LEVEL.diverter;
      manager.setEntityPosition(model.hints[0], yardHint ? [LEVEL.crate.x, 1.47 + bob, run.crateZ]
        : riverHint ? [mechanism.x, 1.47 + bob, mechanism.z] : HIDDEN, false);
      manager.setEntityPosition(model.hints[1], yardHint ? [LEVEL.crate.x, .45 + bob, LEVEL.crate.plate] : HIDDEN, false);
      const height = reducedMotion ? 0 : Math.sin(run.stepTime / .46 * Math.PI) * .53;
      const idle = run.speed < .05 && run.stepTime <= 0;
      const neutral = walkCycle.duration * .25;
      let stride = run.stride / 1.43 % walkCycle.duration;
      if (idle) {
        const current = state.lastPose < 0 ? neutral : state.lastPose;
        const delta = Math.atan2(
          Math.sin((neutral - current) / walkCycle.duration * Math.PI * 2),
          Math.cos((neutral - current) / walkCycle.duration * Math.PI * 2),
        ) / (Math.PI * 2) * walkCycle.duration;
        const settled = current + delta * (reducedMotion ? 1 : Math.min(1, drawStep * 10));
        const swayPose = reducedMotion ? 0 : Math.sin(run.time * 2.2) * .014 * walkCycle.duration;
        stride = (settled + swayPose + walkCycle.duration) % walkCycle.duration;
      }
      const idleSway = idle && !reducedMotion ? Math.sin(run.time * 1.4) * .035 : 0;
      const idleBreath = idle && !reducedMotion ? 1 + Math.sin(run.time * 2.4) * .016 : 1;
      position(manager, model.ranger, [run.x, height, run.z], run.heading + idleSway, [1, idleBreath, 1]);
      if (state.lastPose !== stride) {
        state.lastPose = stride;
        model.animator.applyAnimation(walkCycle.clip, stride);
        model.animator.updateBoneMatrices();
      }
    } finally {
      manager.commitLocalTransformTransaction();
    }
    const diff = state.targetYaw - state.cameraYaw;
    const follow = reducedMotion || !state.ready ? 1 : Math.min(1, drawStep * 12);
    state.cameraYaw += Math.atan2(Math.sin(diff), Math.cos(diff)) * follow;
    state.cameraPitch += (state.targetPitch - state.cameraPitch) * follow;
    const focusTarget = !reducedMotion && run.time < run.focusUntil && riverParts ? .64 : 0;
    state.focus += (focusTarget - state.focus) * (reducedMotion ? 1 : Math.min(1, drawStep * 6));
    const x = run.x, z = run.z;
    const fx = Math.sin(state.cameraYaw), fz = Math.cos(state.cameraYaw);
    const targetX = x + fx * 2.2, targetZ = z + fz * 2.2;
    const targetY = 1.24 + Math.tan(state.cameraPitch) * 7.5;
    const mechanismX = run.action === 'crank' ? LEVEL.crank.x : LEVEL.diverter.x;
    const mechanismZ = run.action === 'crank' ? LEVEL.crank.z : LEVEL.diverter.z;
    camera.lookAt([x - fx * 5.35, 3.35, z - fz * 5.35],
      [targetX + (mechanismX - targetX) * state.focus, targetY + (.98 - targetY) * state.focus,
        targetZ + (mechanismZ - targetZ) * state.focus], UP);
    if (!state.ready) {
      state.ready = true;
      ready(attempt);
    }
  }, [id, attempt, model, walkCycle, view, camera, manager, renderer, riverParts, wildlife, performance, reducedMotion, hintPuzzle,
    paused, movement, cameraInput, command, publish, ready, stage, surfaceNew]);

  return (
    <>
      <Skybox source={SKY} />
      <EnvironmentalLight source={LIGHT} intensity={26_000} />
      {requestedStage >= 1 && <RiverProps set={setRiver} />}
      {requestedStage >= 2 && <TrailProps set={setTrail} />}
      {rendering && model && walkCycle && (start.checkpoint < 1 || riverParts) && (start.checkpoint < 2 || wildlife) && (
        <FilamentView style={StyleSheet.absoluteFillObject} renderCallback={render} enableTransparentRendering={false} />
      )}
    </>
  );
}

function EscapeScene(props: Props) {
  const vulkan = Platform.OS === 'android' && Platform.constants.Model === 'RMX3782';
  return (
    <FilamentScene backend={vulkan ? 'vulkan' : undefined} shadowing={!props.performance} screenSpaceRefraction={false}
      postProcessing={!props.performance} antiAliasing={props.performance ? 'none' : 'FXAA'}>
      <SceneContent {...props} />
    </FilamentScene>
  );
}

export default React.memo(EscapeScene);
