import React, {useCallback, useEffect, useMemo} from 'react';
import {Platform, StyleSheet} from 'react-native';
import {
  EnvironmentalLight, FilamentScene, FilamentView, Skybox, useConfigureAssetShadow, useEntityInScene, useFilamentContext,
  useLightEntity, useModel, useWorkletEffect, type Entity, type FilamentModel, type Float3,
  type FrameInfo, type Mat3f, type MaterialInstance, type TransformManager,
} from 'react-native-filament';
import {useRunOnJS, useSharedValue, type ISharedValue} from 'react-native-worklets-core';
import {applyMove, createRun, encounterHint, gateRise, JUMP_SECONDS, LANE_WIDTH, SEGMENT_LENGTH, SLIDE_SECONDS, segmentAt, STEP, stepRun,
  type HazardKind, type Move, type Run, type RunStart, type Segment} from './runner';
import type {OutfitId, Snapshot} from './progress';

const TRACK_MODELS = [
  require('../../assets/game/jungle-run/canopy0.glb'), require('../../assets/game/jungle-run/canopy-fork0.glb'),
  require('../../assets/game/jungle-run/ruins0.glb'), require('../../assets/game/jungle-run/ruins-fork0.glb'),
] as const;
const RUNNERS: Record<OutfitId, number> = {
  ranger: require('../../assets/game/jungle-run/ranger.glb'), amber: require('../../assets/game/jungle-run/amber.glb'),
  river: require('../../assets/game/jungle-run/river.glb'), orchid: require('../../assets/game/jungle-run/orchid.glb'),
};
const ROOT = require('../../assets/game/jungle-run/root.glb');
const BEAM = require('../../assets/game/jungle-run/beam.glb');
const GAP = require('../../assets/game/jungle-run/gap.glb');
const BLOCK = require('../../assets/game/jungle-run/block.glb');
const RUBBLE = require('../../assets/game/jungle-run/encounter-rubble.glb');
const VINES = require('../../assets/game/jungle-run/encounter-vines.glb');
const FIRE = require('../../assets/game/jungle-run/encounter-fire.glb');
const ROPE = require('../../assets/game/jungle-run/encounter-rope.glb');
const ANCHOR = require('../../assets/game/jungle-run/encounter-anchor.glb');
const GATE = require('../../assets/game/jungle-run/encounter-gate.glb');
const COIN = require('../../assets/game/jungle-run/coin.glb');
const WOOD_DECK = require('../../assets/game/jungle-run/wood-deck.glb');
const STONE_DECK = require('../../assets/game/jungle-run/stone-deck.glb');
const RAINFOREST = require('../../assets/game/jungle-run/rainforest.glb');
const DISTANT_RAINFOREST = require('../../assets/game/jungle-run/rainforest-distance.glb');
const RIVER_WATER = require('../../assets/game/jungle-run/river-water.glb');
const WATERFALL = require('../../assets/game/jungle-run/waterfall.glb');
const LIGHT = {uri: 'RNF_default_env_ibl.ktx'};
const FOREST_LIGHT = {uri: 'jungle-run/rainforest-ibl.ktx'};
const FOREST_SKY = {uri: 'jungle-run/rainforest-sky.ktx'};
const HIDDEN: Float3 = [0, -180, 0];
const UP: Float3 = [0, 1, 0];
const SIDE_AXIS: Float3 = [1, 0, 0];
const TRACK_POOL = {instanceCount: 5};
const COIN_POOL = {instanceCount: 52};
const HAZARD_POOL = {instanceCount: 12};
const ENCOUNTER_POOL = {instanceCount: 5};
const DECK_POOL = {instanceCount: 15};
const CASCADE_POOL = {instanceCount: 2};
const RUNNER_CONFIG = {shouldReleaseSourceData: false};
const QUALITY_AO = {enabled: true, radius: .72, intensity: .82, resolution: .5, quality: 'LOW'} as const;
const PERFORMANCE_AO = {enabled: false} as const;

export type RunHud = Snapshot & {outcome?: 'failed' | 'completed'; hazard: Run['collision']; fork: boolean; hint?: string};
type Props = {
  start: RunStart;
  outfit: OutfitId;
  paused: ISharedValue<boolean>;
  input: ISharedValue<{id: number; move: Move}>;
  onReady: (run: RunStart) => void;
  onHud: (run: RunStart, hud: RunHud) => void;
  reducedMotion: boolean;
  performance: boolean;
  rendering: boolean;
};

type FrameState = {
  run: Run; tracks: Segment[]; index: number; aspect: number; debt: number; drawDebt: number;
  input: number; stopped: boolean; nextHud: number; sentOutcome: boolean; receivedFrame: boolean;
  nextRipple: number; riverMaterials: {material: MaterialInstance; base: Mat3f}[] | null;
  animated: {entity: Entity; kind: 'rope' | 'fire' | 'gate'; lane: number; z: number; index: number}[];
};

function frameStates(): Map<string, FrameState> {
  'worklet';
  const scope = globalThis as typeof globalThis & {jungleRunFrames?: Map<string, FrameState>};
  return scope.jungleRunFrames ?? (scope.jungleRunFrames = new Map());
}

function useRoots(model: FilamentModel) {
  const asset = model.state === 'loaded' ? model.asset : null;
  return useMemo(() => asset?.getAssetInstances().map(instance => instance.getRoot()) ?? null, [asset]);
}

function useTrack(source: number, receiveShadow: boolean) {
  const model = useModel(source, TRACK_POOL);
  const {renderableManager} = useFilamentContext();
  useConfigureAssetShadow({renderableManager, asset: model.state === 'loaded' ? model.asset : undefined, receiveShadow});
  return useRoots(model);
}

function hide(manager: TransformManager, entities: Entity[]) {
  'worklet';
  for (const entity of entities) manager.setEntityPosition(entity, HIDDEN, false);
}

function Content({start, outfit, paused, input, onReady, onHud, reducedMotion, performance, rendering}: Props) {
  const {transformManager, view, camera, renderer, lightManager, nameComponentManager, scene, engine, renderableManager} = useFilamentContext();
  const sun = useLightEntity(lightManager, {
    type: 'directional', intensity: 48_000, direction: [.54, -.79, .29], colorKelvin: 4950, castShadows: !performance,
  });
  useEntityInScene(scene, sun);
  useWorkletEffect(() => {
    'worklet';
    engine.setAutomaticInstancingEnabled(true);
  });
  const canopy = useTrack(TRACK_MODELS[0], !performance);
  const canopyFork = useTrack(TRACK_MODELS[1], !performance);
  const ruins = useTrack(TRACK_MODELS[2], !performance);
  const ruinsFork = useTrack(TRACK_MODELS[3], !performance);
  const forestModel = useModel(RAINFOREST);
  const forestAsset = forestModel.state === 'loaded' ? forestModel.asset : undefined;
  const rainforest = useRoots(forestModel);
  const distantForest = useRoots(useModel(DISTANT_RAINFOREST, TRACK_POOL));
  useConfigureAssetShadow({renderableManager, asset: forestAsset, castShadow: !performance, receiveShadow: !performance});
  const riverModel = useModel(RIVER_WATER, TRACK_POOL);
  const river = useRoots(riverModel);
  const riverAsset = riverModel.state === 'loaded' ? riverModel.asset : undefined;
  const riverSurfaces = useMemo(() => riverAsset?.getRenderableEntities() ?? [], [riverAsset]);
  const cascades = useRoots(useModel(WATERFALL, CASCADE_POOL));
  const root = useRoots(useModel(ROOT, HAZARD_POOL));
  const beam = useRoots(useModel(BEAM, HAZARD_POOL));
  const gap = useRoots(useModel(GAP, HAZARD_POOL));
  const block = useRoots(useModel(BLOCK, HAZARD_POOL));
  const rubble = useRoots(useModel(RUBBLE, ENCOUNTER_POOL));
  const vines = useRoots(useModel(VINES, ENCOUNTER_POOL));
  const fire = useRoots(useModel(FIRE, ENCOUNTER_POOL));
  const rope = useRoots(useModel(ROPE, ENCOUNTER_POOL));
  const anchors = useRoots(useModel(ANCHOR, ENCOUNTER_POOL));
  const gate = useRoots(useModel(GATE, ENCOUNTER_POOL));
  const coins = useRoots(useModel(COIN, COIN_POOL));
  const woodDeck = useRoots(useModel(WOOD_DECK, DECK_POOL));
  const stoneDeck = useRoots(useModel(STONE_DECK, DECK_POOL));
  const ranger = useModel(RUNNERS[outfit], RUNNER_CONFIG);
  const rangerAsset = ranger.state === 'loaded' ? ranger.asset : null;
  useConfigureAssetShadow({renderableManager, asset: rangerAsset ?? undefined, castShadow: !performance});
  const actor = useMemo(() => {
    if (!rangerAsset) return null;
    const animator = rangerAsset.createAnimator(nameComponentManager);
    return {root: rangerAsset.getRoot(), animator, duration: animator.getAnimationDuration(0)};
  }, [rangerAsset, nameComponentManager]);
  const tracks = useMemo(() => {
    if (!canopy || !canopyFork || !ruins || !ruinsFork) return null;
    return [canopy, canopyFork, ruins, ruinsFork];
  }, [canopy, canopyFork, ruins, ruinsFork]);
  const hazards = useMemo(() => root && beam && gap && block && rubble && vines && fire && rope && gate
    ? {root, beam, gap, block, rubble, vines, fire, rope, gate} : null,
  [root, beam, gap, block, rubble, vines, fire, rope, gate]);
  const showReady = useRunOnJS(onReady, [onReady]);
  const publish = useRunOnJS(onHud, [onHud]);
  const id = `${start.id}/${start.continues}`;
  const newSurface = useSharedValue(true);
  useEffect(() => {
    newSurface.value = true;
  }, [rendering, newSurface]);

  useWorkletEffect(() => {
    'worklet';
    frameStates().set(id, {run: createRun(start), tracks: [], index: -1, aspect: 0, debt: 0,
      drawDebt: 0, input: 0, stopped: true, nextHud: 0, sentOutcome: false, receivedFrame: false,
      nextRipple: 0, riverMaterials: null, animated: []});
    return () => {
      'worklet';
      frameStates().delete(id);
    };
  });

  const renderFrame = useCallback(({timeSinceLastFrame}: FrameInfo) => {
    'worklet';
    if (!tracks || !rainforest || !distantForest || !river || !cascades || !hazards || !anchors || !coins || !woodDeck || !stoneDeck || !actor) return false;
    const state = frameStates().get(id);
    const aspect = view.getAspectRatio();
    if (!state || !(aspect > 0)) return false;
    const {run} = state;
    const initialFrame = newSurface.value || !state.receivedFrame || aspect !== state.aspect;
    if (initialFrame) {
      state.aspect = aspect;
      camera.setLensProjection(22, aspect, .28, 108);
      renderer.setClearContent(true);
      newSurface.value = false;
    }
    const stopped = paused.value || run.collision !== null || run.completed;
    const command = input.value;
    const delta = stopped || state.stopped || !Number.isFinite(timeSinceLastFrame)
      ? 0 : Math.min(.055, Math.max(0, timeSinceLastFrame));
    if (!stopped && command.id !== state.input) applyMove(run, command.move);
    state.input = command.id;
    state.stopped = stopped;
    state.debt = stopped ? 0 : state.debt + delta;
    while (state.debt >= STEP) {
      stepRun(run, start, STEP);
      state.debt -= STEP;
    }
    const outcome = run.completed ? 'completed' : run.collision ? 'failed' : undefined;
    const sendOutcome = outcome && !state.sentOutcome;
    if (sendOutcome || (!stopped && run.time >= state.nextHud)) {
      const at = run.distance % SEGMENT_LENGTH;
      const nextFork = !run.segment.fork && at > 20 &&
        segmentAt(start.seed, run.segment.index + 1, start.mode === 'tutorial').fork;
      publish(start, {distance: run.distance, coins: run.coins, outcome,
        hazard: run.collision, fork: (run.segment.fork && at < 7.6) || nextFork, hint: encounterHint(run)});
      state.nextHud = run.time + .16;
      if (sendOutcome) state.sentOutcome = true;
    }
    if (stopped && !initialFrame) return false;
    state.drawDebt += delta;
    if (performance && state.drawDebt < 1 / 30 && !initialFrame && !sendOutcome) return false;
    state.drawDebt = 0;

    const index = run.segment.index;
    const origin = index * SEGMENT_LENGTH;
    const z = run.distance - origin;
    if (!performance && state.riverMaterials === null) {
      state.riverMaterials = [];
      for (const surface of riverSurfaces) {
        try {
          const material = renderableManager.getMaterialInstanceAt(surface, 0);
          const base = material.getMat3fParameter('normalUvMatrix');
          state.riverMaterials.push({material, base});
        } catch {
          // The river retains the baked normal on material providers without UV animation.
        }
      }
    }
    if (state.riverMaterials && run.time >= state.nextRipple) {
      state.nextRipple = run.time + .05;
      const flow = (run.time * .31) % 1;
      for (const {material, base} of state.riverMaterials) {
        material.setMat3fParameter('normalUvMatrix', [
          base[0], base[1], base[2], base[3], base[4], base[5], base[6], base[7] - flow, base[8],
        ]);
      }
    }
    transformManager.openLocalTransformTransaction();
    try {
      if (index !== state.index) {
        state.index = index;
        state.tracks = [];
        state.animated = [];
        const counts = [0, 0, 0, 0];
        const hazardCounts: Record<HazardKind, number> = {root: 0, beam: 0, gap: 0, block: 0,
          rubble: 0, vines: 0, fire: 0, rope: 0, gate: 0};
        const deckCounts = {canopy: 0, ruins: 0};
        let cascadeIndex = 0;
        for (const pool of tracks) hide(transformManager, pool);
        hide(transformManager, rainforest);
        hide(transformManager, distantForest);
        hide(transformManager, river);
        hide(transformManager, cascades);
        for (const pool of Object.values(hazards)) hide(transformManager, pool);
        hide(transformManager, anchors);
        hide(transformManager, woodDeck);
        hide(transformManager, stoneDeck);
        for (let i = -1; i < (performance ? 3 : 4); i++) {
          const segmentIndex = index + i;
          // Extend the current zone behind the start instead of revealing its rear edge.
          const track = segmentAt(start.seed, Math.max(0, segmentIndex), start.mode === 'tutorial');
          const slot = (track.zone === 'ruins' ? 2 : 0) + (track.fork ? 1 : 0);
          const trackEntity = tracks[slot][counts[slot]++];
          if (trackEntity) transformManager.setEntityPosition(trackEntity, [0, 0, i * SEGMENT_LENGTH], false);
          const forestEntity = !performance && i === 0 ? rainforest[0] : distantForest[i + 1];
          const mirror = Math.abs(segmentIndex) % 2 === 1;
          if (forestEntity) {
            transformManager.setEntityRotation(forestEntity, mirror ? Math.PI : 0, UP, false);
            transformManager.setEntityPosition(forestEntity, [0, 0, (i + (mirror ? 1 : 0)) * SEGMENT_LENGTH], true);
          }
          const riverEntity = river[i + 1];
          if (riverEntity) transformManager.setEntityPosition(riverEntity, [0, 0, i * SEGMENT_LENGTH], false);
          if (segmentIndex >= 0 && segmentIndex % 6 === 0) {
            const cascade = cascades[cascadeIndex++];
            if (cascade) {
              const side = segmentIndex % 12 === 0 ? 1 : -1;
              transformManager.setEntityRotation(cascade, Math.PI + side * .34, UP, false);
              transformManager.setEntityPosition(cascade, [side * 6.35, -1.65, i * SEGMENT_LENGTH + 23.2], true);
            }
          }
          if (!track.fork) {
            const deck = track.zone === 'ruins' ? stoneDeck : woodDeck;
            const hole = segmentIndex >= 0 ? track.hazards.find(hazard => hazard.kind === 'gap' || hazard.kind === 'rope') : undefined;
            for (let lane = -1; lane <= 1; lane++) {
              if (lane === hole?.lane) continue;
              const board = deck[deckCounts[track.zone]++];
              if (board) transformManager.setEntityPosition(board, [-lane * LANE_WIDTH, 0, i * SEGMENT_LENGTH + 13], false);
            }
          }
          if (i < 0) continue;
          state.tracks.push(track);
          for (const hazard of track.hazards) {
            const entity = hazards[hazard.kind][hazardCounts[hazard.kind]++];
            if (!entity) continue;
            const offset = i * SEGMENT_LENGTH + hazard.offset;
            if (hazard.kind === 'rope' || hazard.kind === 'fire' || hazard.kind === 'gate') {
              state.animated.push({entity, kind: hazard.kind, lane: hazard.lane, z: offset, index: track.index});
              if (hazard.kind === 'rope') {
                const anchor = anchors[hazardCounts.rope - 1];
                if (anchor) transformManager.setEntityPosition(anchor, [0, 0, offset + 3.9], false);
              }
            } else {
              transformManager.setEntityPosition(entity, [-hazard.lane * LANE_WIDTH, 0, offset], false);
            }
          }
        }
      }
      for (const item of state.animated) {
        const x = -item.lane * LANE_WIDTH;
        if (item.kind === 'rope') {
          const latched = run.swing > 0 && item.index === index;
          const pivotZ = item.z + 3.9;
          const drop = 4.2 - (latched ? run.height + 1.48 : 1.9);
          const reach = pivotZ - (latched ? z : item.z);
          transformManager.setEntityScale(item.entity, [1, Math.hypot(drop, reach), 1], false);
          transformManager.setEntityRotation(item.entity, Math.atan2(reach, drop), SIDE_AXIS, true);
          transformManager.setEntityPosition(item.entity, [x, 4.2, pivotZ], true);
        } else if (item.kind === 'gate') {
          transformManager.setEntityPosition(item.entity, [x, gateRise(run.time, item.index), item.z], false);
        } else {
          const flicker = performance || reducedMotion ? 1 : .91 + .12 * Math.sin(run.time * 13 + item.index);
          transformManager.setEntityScale(item.entity, [1, flicker, 1], false);
          transformManager.setEntityPosition(item.entity, [x, 0, item.z], true);
        }
      }
      let coin = 0;
      for (const track of state.tracks) {
        for (let item = 0; item < track.pickups.length; item++) {
          const point = track.pickups[item];
          const entity = coins[coin++];
          if (!entity) continue;
          if (track.index === index && (run.pickupMask & (1 << item)) !== 0) {
            transformManager.setEntityPosition(entity, HIDDEN, false);
          } else {
            const offset = track.index * SEGMENT_LENGTH + point.offset - origin;
            if (offset < z - 1.4) transformManager.setEntityPosition(entity, HIDDEN, false);
            else {
              const bob = .048 * Math.sin(run.time * 5 + item);
              transformManager.setEntityRotation(entity, run.time * 2.8 + item * .27, UP, false);
              transformManager.setEntityPosition(entity, [-point.lane * LANE_WIDTH, point.height + bob, offset], true);
            }
          }
        }
      }
      for (let i = coin; i < coins.length; i++) transformManager.setEntityPosition(coins[i], HIDDEN, false);
      const crouch = run.slide > 0 ? Math.min(1, (SLIDE_SECONDS - run.slide) / .1, run.slide / .12) : 0;
      const phase = run.swing > 0 ? actor.duration * .14 : crouch > .18 ? actor.duration * .30 : run.jump > 0
        ? actor.duration * (.14 + .27 * (1 - run.jump / JUMP_SECONDS))
        : (run.distance / 6.3) % Math.max(.01, actor.duration);
      transformManager.setEntityRotation(actor.root, crouch * 1.22 - (run.height > .2 ? .10 : 0), SIDE_AXIS, false);
      transformManager.setEntityPosition(actor.root, [-run.x, run.height + crouch * .1, z - crouch * .38], true);
      actor.animator.applyAnimation(0, phase);
    } finally {
      transformManager.commitLocalTransformTransaction();
    }
    actor.animator.updateBoneMatrices();
    const shake = reducedMotion ? 0 : .024 * Math.sin(run.distance * 2.3);
    camera.lookAt([-run.x * .24, 5.25 + shake, z - 8.25], [-run.x * .08, .85, z + 8.1], UP);
    if (!state.receivedFrame) {
      state.receivedFrame = true;
      showReady(start);
    }
  }, [actor, anchors, camera, coins, hazards, id, input, paused, performance, publish, reducedMotion, renderer,
    showReady, start, tracks, rainforest, distantForest, river, cascades, riverSurfaces, renderableManager,
    transformManager, view, newSurface, woodDeck, stoneDeck]);

  return (
    <>
      <Skybox source={FOREST_SKY} />
      <EnvironmentalLight source={FOREST_LIGHT} intensity={25_000} />
      {rendering && tracks && rainforest && distantForest && river && cascades && hazards && anchors && coins && woodDeck && stoneDeck && actor && (
        <FilamentView style={styles.surface} enableTransparentRendering={false} renderCallback={renderFrame} />
      )}
    </>
  );
}

function JungleScene(props: Props) {
  const useVulkan = Platform.OS === 'android' && Platform.constants.Model === 'RMX3782';
  return (
    <FilamentScene backend={useVulkan ? 'vulkan' : undefined} shadowing={!props.performance} screenSpaceRefraction={false}
      postProcessing={!props.performance} antiAliasing={props.performance ? 'none' : 'FXAA'}
      ambientOcclusionOptions={props.performance ? PERFORMANCE_AO : QUALITY_AO}>
      <Content {...props} />
    </FilamentScene>
  );
}

function OutfitContent({outfit}: {outfit: OutfitId}) {
  const {view, camera, renderer, lightManager, scene, nameComponentManager} = useFilamentContext();
  const model = useModel(RUNNERS[outfit], RUNNER_CONFIG);
  const asset = model.state === 'loaded' ? model.asset : null;
  const animator = useMemo(() => asset?.createAnimator(nameComponentManager), [asset, nameComponentManager]);
  const sun = useLightEntity(lightManager, {
    type: 'directional', intensity: 68_000, direction: [-.3, -.7, -.4], colorKelvin: 5800,
  });
  useEntityInScene(scene, sun);
  const render = useCallback(() => {
    'worklet';
    const aspect = view.getAspectRatio();
    if (!(aspect > 0)) return false;
    renderer.setClearContent(true);
    camera.setLensProjection(42, aspect, .2, 15);
    camera.lookAt([2.2, 1.3, 3.5], [.1, .93, 0], UP);
    animator?.applyAnimation(0, .19);
    animator?.updateBoneMatrices();
  }, [camera, renderer, view, animator]);
  return (
    <>
      <Skybox colorInHex="#274337" />
      <EnvironmentalLight source={LIGHT} intensity={24_000} />
      {model.state === 'loaded' && <FilamentView style={styles.surface} enableTransparentRendering={false} renderCallback={render} />}
    </>
  );
}

export function JungleOutfitPreview({outfit}: {outfit: OutfitId}) {
  const useVulkan = Platform.OS === 'android' && Platform.constants.Model === 'RMX3782';
  return (
    <FilamentScene backend={useVulkan ? 'vulkan' : undefined} shadowing={false}>
      <OutfitContent outfit={outfit} />
    </FilamentScene>
  );
}

export default React.memo(JungleScene);

const styles = StyleSheet.create({surface: {flex: 1}});
