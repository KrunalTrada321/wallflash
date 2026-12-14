import React, {useCallback, useEffect, useMemo} from 'react';
import {StyleSheet} from 'react-native';
import {
  EnvironmentalLight,
  FilamentScene,
  FilamentView,
  Light,
  Skybox,
  useFilamentContext,
  useModel,
  useSyncSharedValue,
  type Entity,
  type DynamicResolutionOptions,
  type FilamentInstance,
  type Float3,
  type FrameInfo,
  type NameComponentManager,
  type TransformManager,
} from 'react-native-filament';
import type {SharedValue} from 'react-native-reanimated';
import {useRunOnJS, useSharedValue, type ISharedValue} from 'react-native-worklets-core';
import city from './waterfront.json';
import {
  cameraClearance,
  canEnter,
  createWorld,
  groundHeight,
  jump,
  SIMULATION_STEP,
  startDelivery,
  stepWorld,
  toggleVehicle,
  type World,
} from './simulation';
import {PEDESTRIAN_COUNT} from './pedestrians';
import {
  attackPeople, createPeople, createTraffic, KNOCKDOWN_SECONDS, TRAFFIC_COUNT, TRAFFIC_VARIANTS,
  updatePerson, updateTraffic, weaponInfo, type StreetAction, type Weapon,
} from './streetLife';

const CITY_MODEL = {uri: 'open-city/city_block.glb'};
const COURIER_MODEL = {uri: 'open-city/courier.glb'};
const HERO_MODEL = {uri: 'open-city/hero.glb'};
const RUNNER_MODEL = {uri: 'open-city/runner.glb'};
const CAR_MODEL = {uri: 'open-city/car.glb'};
const CHECKPOINT_MODEL = {uri: 'open-city/checkpoint.glb'};
const [VELOCITY_MODEL, APEX_MODEL, COASTLINE_MODEL] = TRAFFIC_VARIANTS.map(name => ({uri: `open-city/traffic_${name}.glb`}));
const BLASTER_MODEL = {uri: 'open-city/blaster_pulse.glb'};
const SCATTER_MODEL = {uri: 'open-city/blaster_scatter.glb'};
const PULSE_MODEL = {uri: 'open-city/pulse.glb'};
const RIPPLE_MODEL = {uri: 'open-city/ripple.glb'};
const VERTICAL: [number, number, number] = [0, 1, 0];
const HALF_PI = Math.PI / 2;
const AXLE: Float3 = [1, 0, 0];
const PEDESTRIANS_PER_MODEL = Math.ceil(PEDESTRIAN_COUNT / 2);
const PEDESTRIAN_INSTANCES = {instanceCount: PEDESTRIANS_PER_MODEL, shouldReleaseSourceData: false};
const VELOCITY_INSTANCES = {instanceCount: Math.ceil(TRAFFIC_COUNT / TRAFFIC_VARIANTS.length)};
const APEX_INSTANCES = {instanceCount: Math.ceil((TRAFFIC_COUNT - 1) / TRAFFIC_VARIANTS.length)};
const COASTLINE_INSTANCES = {instanceCount: Math.floor(TRAFFIC_COUNT / TRAFFIC_VARIANTS.length)};
const SHOT_INSTANCES = {instanceCount: 3};
const SCENE_RESOLUTION: DynamicResolutionOptions = {enabled: true, homogeneousScaling: true, minScale: [0.66, 0.66]};
export const CITY_ASSET_COUNT = 13;
export type StreetSound = 'swing' | 'punch' | 'pulse' | 'scatter' | 'splash';

export type GameHud = {
  walking: boolean;
  canInteract: boolean;
  exitRequested: boolean;
  exitBlocked: boolean;
  x: number;
  z: number;
  yaw: number;
  carX: number;
  carZ: number;
  pace: number;
  steps: number;
  speed: number;
  nitro: number;
  boosting: boolean;
  swimming: boolean;
  hit: boolean;
  knockdown: boolean;
  streetSound: StreetSound;
  streetSoundId: number;
  attempt: number;
  mission: World['mission'];
  checkpoint: number;
  remaining: number;
};

type SceneProps = {
  joystick: SharedValue<{x: number; y: number}>;
  orbit: SharedValue<number>;
  pitch: SharedValue<number>;
  autoRun: SharedValue<boolean>;
  throttle: SharedValue<number>;
  brake: SharedValue<number>;
  steerLeft: SharedValue<number>;
  steerRight: SharedValue<number>;
  nitro: SharedValue<number>;
  paused: ISharedValue<boolean>;
  interaction: ISharedValue<number>;
  attempt: ISharedValue<number>;
  engineLevel: ISharedValue<number>;
  streetAction: ISharedValue<StreetAction>;
  equippedWeapon: ISharedValue<Weapon>;
  onHud: (hud: GameHud) => void;
  onAssetsLoaded: (count: number) => void;
};

function setPose(manager: TransformManager, entity: Entity, x: number, y: number, z: number, yaw: number) {
  'worklet';
  manager.setEntityRotation(entity, yaw, VERTICAL, false);
  manager.setEntityPosition(entity, [x, y, z], true);
}

function setTiltedPose(manager: TransformManager, entity: Entity, x: number, y: number, z: number, yaw: number, tilt: number, roll = 0) {
  'worklet';
  manager.setEntityRotation(entity, tilt, AXLE, false);
  if (roll) manager.setEntityRotation(entity, roll, [0, 0, 1], true);
  manager.setEntityRotation(entity, yaw, VERTICAL, true);
  manager.setEntityPosition(entity, [x, y, z], true);
}

function interpolateAngle(from: number, to: number, amount: number) {
  'worklet';
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * amount;
}

type Actor = {entity: Entity; animator: ReturnType<FilamentInstance['createAnimator']>; idle: number; walk: number; run: number;
  walkDuration: number; runDuration: number; jump: number; jumpDuration: number; punch: number; punchDuration: number};

function actor(instance: FilamentInstance, names: NameComponentManager): Actor {
  const animator = instance.createAnimator(names);
  let idle = 0;
  let walk = 0;
  let run = 0;
  let jumpClip = -1;
  let punch = -1;
  for (let i = 0; i < animator.getAnimationCount(); i += 1) {
    const name = animator.getAnimationName(i);
    if (name.endsWith('_Idle')) idle = i;
    if (name.endsWith('_Walk')) walk = i;
    if (name.endsWith('_Run')) run = i;
    if (name.endsWith('_Jump')) jumpClip = i;
    if (name.endsWith('_Punch')) punch = i;
  }
  return {entity: instance.getRoot(), animator, idle, walk, run, jump: jumpClip, punch,
    jumpDuration: jumpClip >= 0 ? animator.getAnimationDuration(jumpClip) : 0,
    punchDuration: punch >= 0 ? animator.getAnimationDuration(punch) : 0,
    walkDuration: animator.getAnimationDuration(walk), runDuration: animator.getAnimationDuration(run)};
}

function animate(actorData: Actor, clip: number, time: number) {
  'worklet';
  actorData.animator.applyAnimation(clip, time);
  actorData.animator.updateBoneMatrices();
}

function createDrawState() {
  const world = createWorld();
  return {
    frameTime: 0,
    hudTime: 0.1,
    interaction: 0,
    aspect: 0,
    marker: -2,
    heroX: world.heroX,
    heroZ: world.heroZ,
    heroYaw: world.heroYaw,
    carX: world.carX,
    carZ: world.carZ,
    carYaw: world.carYaw,
    cameraYaw: HALF_PI,
    cameraLocked: false,
    cameraPitch: 0,
    cameraX: world.heroX - 6,
    cameraY: 4,
    cameraZ: world.heroZ,
    time: 0,
    peopleTime: 0.04,
    peopleVisible: Array<boolean>(PEDESTRIAN_COUNT).fill(true),
    trafficVisible: Array<boolean>(TRAFFIC_COUNT).fill(true),
    handledAction: 0,
    punchTime: 0,
    jumpTime: 0,
    attackCooldown: 0,
    hitTime: 0,
    knockdownTime: 0,
    aimKick: 0,
    visibleWeapon: 'fists' as Weapon,
    weaponsPlaced: false,
    heroLean: 0,
    lastHeroHeading: world.heroYaw,
    streetSound: 'punch' as StreetSound,
    streetSoundId: 0,
    pulseTime: 0,
    pulseX: 0,
    pulseY: 0,
    pulseZ: 0,
    pulseYaw: 0,
    pulseRange: 1,
    scatterShot: false,
    effectVisible: true,
    rippleTime: 0,
    rippleX: 0,
    rippleZ: 0,
    rippleVisible: true,
    renderedWalking: false,
    carPlaced: false,
    wheelSpin: 0,
    wheelSteer: 0,
    heroClip: -1,
    previousClip: -1,
    previousClipTime: 0,
    heroClipTime: 0,
    heroBlend: 1,
  };
}

function SceneContent(props: SceneProps) {
  const {camera, view, transformManager, nameComponentManager} = useFilamentContext();
  const cityModel = useModel(CITY_MODEL);
  const heroModel = useModel(HERO_MODEL, {shouldReleaseSourceData: false});
  const couriers = useModel(COURIER_MODEL, PEDESTRIAN_INSTANCES);
  const runners = useModel(RUNNER_MODEL, PEDESTRIAN_INSTANCES);
  const car = useModel(CAR_MODEL);
  const marker = useModel(CHECKPOINT_MODEL);
  const velocity = useModel(VELOCITY_MODEL, VELOCITY_INSTANCES);
  const apex = useModel(APEX_MODEL, APEX_INSTANCES);
  const coastline = useModel(COASTLINE_MODEL, COASTLINE_INSTANCES);
  const blaster = useModel(BLASTER_MODEL);
  const scatter = useModel(SCATTER_MODEL);
  const pulseModel = useModel(PULSE_MODEL, SHOT_INSTANCES);
  const rippleModel = useModel(RIPPLE_MODEL);
  const cityAsset = cityModel.state === 'loaded' ? cityModel.asset : undefined;
  const carAsset = car.state === 'loaded' ? car.asset : undefined;
  const courierAsset = couriers.state === 'loaded' ? couriers.asset : undefined;
  const runnerAsset = runners.state === 'loaded' ? runners.asset : undefined;
  const heroAsset = heroModel.state === 'loaded' ? heroModel.asset : undefined;
  const carEntity = car.state === 'loaded' ? car.rootEntity : undefined;
  const markerEntity = marker.state === 'loaded' ? marker.rootEntity : undefined;
  const pulseAsset = pulseModel.state === 'loaded' ? pulseModel.asset : undefined;
  const pulseEntities = useMemo(() => pulseAsset?.getAssetInstances().map(instance => instance.getRoot()), [pulseAsset]);
  const rippleEntity = rippleModel.state === 'loaded' ? rippleModel.rootEntity : undefined;
  const blasterEntity = blaster.state === 'loaded' ? blaster.rootEntity : undefined;
  const scatterEntity = scatter.state === 'loaded' ? scatter.rootEntity : undefined;
  const velocityAsset = velocity.state === 'loaded' ? velocity.asset : undefined;
  const apexAsset = apex.state === 'loaded' ? apex.asset : undefined;
  const coastlineAsset = coastline.state === 'loaded' ? coastline.asset : undefined;
  const trafficEntities = useMemo(() => {
    if (!velocityAsset || !apexAsset || !coastlineAsset) return undefined;
    const groups = [velocityAsset, apexAsset, coastlineAsset].map(asset => asset.getAssetInstances());
    return Array.from({length: TRAFFIC_COUNT}, (_, index) => groups[index % groups.length][Math.floor(index / groups.length)].getRoot());
  }, [velocityAsset, apexAsset, coastlineAsset]);
  const assetsLoaded = [cityAsset, carAsset, courierAsset, runnerAsset, heroAsset, markerEntity,
    velocityAsset, apexAsset, coastlineAsset, blasterEntity, scatterEntity, pulseAsset, rippleEntity].filter(Boolean).length;
  const {onAssetsLoaded} = props;
  useEffect(() => onAssetsLoaded(assetsLoaded), [assetsLoaded, onAssetsLoaded]);
  const characterSet = useMemo(() => {
    if (!courierAsset || !runnerAsset || !heroAsset) return undefined;
    const male = courierAsset.getAssetInstances().map(item => actor(item, nameComponentManager));
    const female = runnerAsset.getAssetInstances().map(item => actor(item, nameComponentManager));
    const hero = actor(heroAsset.getAssetInstances()[0], nameComponentManager);
    const people = male.flatMap((item, index) => [item, female[index]]).slice(0, PEDESTRIAN_COUNT);
    return {hero, people, hand: heroAsset.getFirstEntityByName('Palm.R')};
  }, [courierAsset, runnerAsset, heroAsset, nameComponentManager]);
  const wheels = useMemo(() => {
    if (!carAsset) return [];
    return ['fl', 'fr', 'rl', 'rr'].flatMap((suffix, index) => {
      const turn = carAsset.getFirstEntityByName(`steer_${suffix}`);
      const spin = carAsset.getFirstEntityByName(`spin_${suffix}`);
      if (!turn || !spin) return [];
      return [{turn, spin, front: index < 2, origin: transformManager.getTransform(turn).translation}];
    });
  }, [carAsset, transformManager]);
  const initialWorld = useMemo(createWorld, []);
  const initialDrawState = useMemo(createDrawState, []);
  const initialPeople = useMemo(createPeople, []);
  const initialTraffic = useMemo(createTraffic, []);
  const simulation = useSharedValue(initialWorld);
  const drawState = useSharedValue(initialDrawState);
  const peopleState = useSharedValue(initialPeople);
  const trafficState = useSharedValue(initialTraffic);
  const stick = useSyncSharedValue(props.joystick);
  const orbit = useSyncSharedValue(props.orbit);
  const pitch = useSyncSharedValue(props.pitch);
  const autoRun = useSyncSharedValue(props.autoRun);
  const throttle = useSyncSharedValue(props.throttle);
  const brake = useSyncSharedValue(props.brake);
  const steerLeft = useSyncSharedValue(props.steerLeft);
  const steerRight = useSyncSharedValue(props.steerRight);
  const nitro = useSyncSharedValue(props.nitro);
  const {paused, interaction, attempt, engineLevel, streetAction, equippedWeapon, onHud} = props;
  const publish = useRunOnJS(onHud, [onHud]);

  const renderFrame = useCallback(({timeSinceLastFrame}: FrameInfo) => {
    'worklet';
    if (!cityAsset || !characterSet || !carEntity || !markerEntity || !trafficEntities || !pulseEntities || !rippleEntity
      || !blasterEntity || !scatterEntity) {
      return;
    }
    const previous = drawState.value;
    const world = simulation.value;
    const people = peopleState.value;
    const traffic = trafficState.value;
    const aspect = view.getAspectRatio();
    if (!(aspect > 0)) {
      return;
    }
    if (aspect !== previous.aspect) {
      camera.setLensProjection(28, aspect, 0.36, 620);
      previous.aspect = aspect;
    }
    if (paused.value) {
      previous.frameTime = 0;
      previous.handledAction = streetAction.value.id;
      return;
    }

    const dt = Math.min(0.10, Math.max(0, timeSinceLastFrame));
    previous.time += dt;
    previous.attackCooldown = Math.max(0, previous.attackCooldown - dt);
    previous.hitTime = Math.max(0, previous.hitTime - dt);
    previous.knockdownTime = Math.max(0, previous.knockdownTime - dt);
    previous.aimKick = Math.max(0, previous.aimKick - dt);
    previous.punchTime = Math.max(0, previous.punchTime - dt);
    previous.jumpTime = Math.max(0, previous.jumpTime - dt);
    previous.pulseTime = Math.max(0, previous.pulseTime - dt);
    previous.rippleTime = Math.max(0, previous.rippleTime - dt);
    const command = attempt.value;
    const switching = interaction.value !== previous.interaction;
    const restarting = command > world.attempt;
    if (restarting) {
      startDelivery(world, command);
    } else if (switching) {
      toggleVehicle(world);
    }
    if (restarting || switching) {
      previous.interaction = interaction.value;
      previous.hudTime = 0.1;
      previous.heroX = world.heroX;
      previous.heroZ = world.heroZ;
      previous.heroYaw = world.heroYaw;
      previous.carX = world.carX;
      previous.carZ = world.carZ;
      previous.carYaw = world.carYaw;
    }

    const input = stick.value;
    const orbitAngle = orbit.value;
    const gas = throttle.value;
    const reverse = brake.value;
    const steeringInput = steerRight.value - steerLeft.value;
    const wantsBoost = nitro.value > 0;
    const continuousRun = autoRun.value;
    const level = engineLevel.value;
    const wasWalking = world.walking;
    const wasSwimming = world.swimming;
    const oldSoundId = previous.streetSoundId;
    const wasExiting = world.exitRequested;
    const lastSteps = world.steps;
    const hadPace = world.heroPace > 0.10;
    const lastCheckpoint = world.checkpoint;
    const lastMission = world.mission;
    const couldInteract = !world.walking || canEnter(world);
    const wasBoosting = world.boosting;
    const action = streetAction.value;
    if (action.id !== previous.handledAction) {
      previous.handledAction = action.id;
      if (action.kind === 'jump' && jump(world)) previous.jumpTime = 1;
      if (action.kind === 'attack' && world.walking && !world.swimming && previous.attackCooldown === 0) {
        const fists = action.weapon === 'fists';
        const yaw = fists ? world.heroYaw : world.walkingYaw + orbitAngle;
        const strike = attackPeople(people, action.weapon, world.heroX, world.heroZ, yaw);
        world.heroYaw = strike.yaw;
        previous.attackCooldown = weaponInfo[action.weapon].cooldown;
        previous.punchTime = fists ? 0.38 : 0;
        if (strike.hit) previous.hitTime = 0.30;
        if (strike.downed) previous.knockdownTime = 0.42;
        previous.streetSound = action.weapon === 'fists' ? strike.hit ? 'punch' : 'swing' : action.weapon;
        previous.streetSoundId += 1;
        if (!fists) {
          previous.aimKick = 0.18;
          previous.pulseTime = 0.12;
          previous.pulseX = world.heroX + Math.sin(strike.yaw) * 0.48;
          previous.pulseY = groundHeight(world.heroX, world.heroZ) + world.lift + 1.27;
          previous.pulseZ = world.heroZ + Math.cos(strike.yaw) * 0.48;
          previous.pulseYaw = strike.yaw;
          previous.pulseRange = Math.max(0.1, strike.range - 0.48);
          previous.scatterShot = action.weapon === 'scatter';
        }
      }
    }
    updateTraffic(traffic, dt, world.walking ? world.heroX : world.carX, world.walking ? world.heroZ : world.carZ, world.carX, world.carZ);
    previous.frameTime += dt;
    while (previous.frameTime >= SIMULATION_STEP) {
      previous.heroX = world.heroX;
      previous.heroZ = world.heroZ;
      previous.heroYaw = world.heroYaw;
      previous.carX = world.carX;
      previous.carZ = world.carZ;
      previous.carYaw = world.carYaw;
      stepWorld(world, input.x, input.y, gas, reverse, orbitAngle, level, continuousRun, steeringInput, wantsBoost, traffic);
      previous.frameTime -= SIMULATION_STEP;
    }
    const alpha = previous.frameTime / SIMULATION_STEP;
    const heroX = previous.heroX + (world.heroX - previous.heroX) * alpha;
    const heroZ = previous.heroZ + (world.heroZ - previous.heroZ) * alpha;
    const heroYaw = interpolateAngle(previous.heroYaw, world.heroYaw, alpha);
    const carX = previous.carX + (world.carX - previous.carX) * alpha;
    const carZ = previous.carZ + (world.carZ - previous.carZ) * alpha;
    const carYaw = interpolateAngle(previous.carYaw, world.carYaw, alpha);
    const hero = characterSet.hero;
    const heroFloor = groundHeight(heroX, heroZ) + world.lift;
    const carFloor = groundHeight(carX, carZ);
    const focusX = world.walking ? heroX : carX;
    const focusZ = world.walking ? heroZ : carZ;
    const sprintBlend = Math.max(0, Math.min(1, (world.heroPace - 2.16) / 2.75));
    const turn = heroYaw - previous.lastHeroHeading;
    const turnLean = Math.max(-0.23, Math.min(0.23, Math.atan2(Math.sin(turn), Math.cos(turn)) * 1.7)) * sprintBlend;
    previous.heroLean += (turnLean - previous.heroLean) * Math.min(1, dt * 10);
    previous.lastHeroHeading = heroYaw;
    if (world.swimming && !wasSwimming) {
      previous.streetSound = 'splash';
      previous.streetSoundId += 1;
    }
    if (world.swimming && previous.rippleTime === 0 && (!wasSwimming || world.heroPace > 0.2)) {
      previous.rippleTime = 0.7;
      previous.rippleX = heroX;
      previous.rippleZ = heroZ;
    }
    transformManager.openLocalTransformTransaction();
    try {
      if (world.walking || previous.renderedWalking) {
        if (world.swimming) {
          setTiltedPose(transformManager, hero.entity, heroX, heroFloor + 0.46 + Math.sin(previous.time * 4) * 0.07,
            heroZ, heroYaw, 0.86);
        } else if (world.walking && sprintBlend > 0) {
          setTiltedPose(transformManager, hero.entity, heroX, heroFloor, heroZ, heroYaw, sprintBlend * 0.14, previous.heroLean);
        } else {
          setPose(transformManager, hero.entity, heroX, world.walking ? heroFloor : -12, heroZ, heroYaw);
        }
      }
      previous.renderedWalking = world.walking;
      if (!world.walking || !wasWalking || switching || restarting || !previous.carPlaced) {
        setPose(transformManager, carEntity, carX, carFloor + 0.012, carZ, carYaw);
        previous.carPlaced = true;
      }
      const spinning = Math.abs(world.speed) > 0.02;
      const steeringChanged = Math.abs(previous.wheelSteer - world.steering) > 0.002;
      if (spinning || steeringChanged) {
        previous.wheelSpin = (previous.wheelSpin + world.speed / 0.35 * dt) % (Math.PI * 2);
        previous.wheelSteer = world.steering;
        for (const wheel of wheels) {
          if (wheel.front && steeringChanged) setPose(transformManager, wheel.turn, ...wheel.origin, -world.steering * 0.37);
          if (spinning) transformManager.setEntityRotation(wheel.spin, previous.wheelSpin, AXLE, false);
        }
      }
      for (let index = 0; index < trafficEntities.length; index += 1) {
        const entity = trafficEntities[index];
        const movingCar = traffic[index];
        const nearby = Math.abs(movingCar.x - focusX) < 120 && Math.abs(movingCar.z - focusZ) < 120;
        if (nearby) {
          setPose(transformManager, entity, movingCar.x, groundHeight(movingCar.x, movingCar.z), movingCar.z, movingCar.yaw);
        } else if (previous.trafficVisible[index]) {
          transformManager.setEntityPosition(entity, [0, -12, 0], false);
        }
        previous.trafficVisible[index] = nearby;
      }
      if (previous.pulseTime > 0) {
        const width = 0.32 + 0.68 * previous.pulseTime / 0.12;
        for (let index = 0; index < pulseEntities.length; index += 1) {
          const trace = pulseEntities[index];
          if (index === 0 || previous.scatterShot) {
            const spread = index === 0 ? 0 : index === 1 ? -0.12 : 0.12;
            const length = index === 0 ? previous.pulseRange : previous.pulseRange * 0.76;
            transformManager.setEntityScale(trace, [width, width, length], false);
            transformManager.setEntityRotation(trace, previous.pulseYaw + spread, VERTICAL, true);
            transformManager.setEntityPosition(trace, [previous.pulseX, previous.pulseY, previous.pulseZ], true);
          } else {
            transformManager.setEntityPosition(trace, [0, -12, 0], false);
          }
        }
      } else if (previous.effectVisible) {
        for (const trace of pulseEntities) transformManager.setEntityPosition(trace, [0, -12, 0], false);
      }
      previous.effectVisible = previous.pulseTime > 0;
      if (previous.rippleTime > 0) {
        const spread = 0.50 + (0.7 - previous.rippleTime) * 1.9;
        transformManager.setEntityScale(rippleEntity, [spread, 1, spread], false);
        transformManager.setEntityPosition(rippleEntity, [previous.rippleX, city.water.surface + 0.025, previous.rippleZ], true);
      } else if (previous.rippleVisible) {
        transformManager.setEntityPosition(rippleEntity, [0, -12, 0], false);
      }
      previous.rippleVisible = previous.rippleTime > 0;
    } finally {
      transformManager.commitLocalTransformTransaction();
    }

    const markerIndex = world.mission === 'running' ? world.checkpoint : -1;
    if (markerIndex !== previous.marker) {
      const checkpoint = city.checkpoints[markerIndex];
      transformManager.setEntityPosition(
        markerEntity,
        checkpoint ? [checkpoint.x, groundHeight(checkpoint.x, checkpoint.z), checkpoint.z] : [0, -12, 0],
        false,
      );
      previous.marker = markerIndex;
    }

    if (world.walking) {
      const moving = world.heroPace > 0.10;
      const jumping = !world.swimming && world.lift > 0 && hero.jump >= 0;
      const punching = previous.punchTime > 0 && hero.punch >= 0;
      const clip = jumping ? hero.jump : punching ? hero.punch : world.swimming && moving ? hero.run :
        !moving ? hero.idle : sprintBlend > 0 ? hero.run : hero.walk;
      if (clip !== previous.heroClip) {
        previous.previousClip = previous.heroClip;
        previous.previousClipTime = previous.heroClipTime;
        previous.heroClip = clip;
        previous.heroClipTime = 0;
        previous.heroBlend = previous.previousClip < 0 || (clip === hero.run && previous.previousClip === hero.walk) ||
          (clip === hero.walk && previous.previousClip === hero.run) ? 1 : 0;
      }
      if (jumping) previous.heroClipTime = Math.min(hero.jumpDuration * 0.99, (1 - previous.jumpTime) * hero.jumpDuration);
      else if (punching) previous.heroClipTime = Math.min(hero.punchDuration * 0.99, (1 - previous.punchTime / 0.38) * hero.punchDuration);
      else if (world.swimming) previous.heroClipTime += dt * 0.85;
      else if (moving) previous.heroClipTime = world.gait * 0.5 * (clip === hero.run ? hero.runDuration : hero.walkDuration);
      else previous.heroClipTime += dt;
      hero.animator.applyAnimation(clip, previous.heroClipTime);
      if (previous.heroBlend < 1) {
        previous.heroBlend = Math.min(1, previous.heroBlend + dt / 0.18);
        previous.previousClipTime += dt;
        hero.animator.applyCrossFade(previous.previousClip, previous.previousClipTime, previous.heroBlend);
      } else if (!world.swimming && !punching && !jumping && sprintBlend > 0 && sprintBlend < 1) {
        hero.animator.applyCrossFade(hero.walk, world.gait * 0.5 * hero.walkDuration, sprintBlend);
      }
      hero.animator.updateBoneMatrices();
    }
    const drawnWeapon = world.walking && !world.swimming ? equippedWeapon.value : 'fists';
    if (!previous.weaponsPlaced || drawnWeapon !== previous.visibleWeapon) {
      if (drawnWeapon !== 'pulse') transformManager.setEntityPosition(blasterEntity, [0, -12, 0], false);
      if (drawnWeapon !== 'scatter') transformManager.setEntityPosition(scatterEntity, [0, -12, 0], false);
      previous.weaponsPlaced = true;
      previous.visibleWeapon = drawnWeapon;
    }
    if (drawnWeapon !== 'fists') {
      const palm = characterSet.hand ? transformManager.getWorldTransform(characterSet.hand).translation :
        [heroX + Math.cos(heroYaw) * 0.26, heroFloor + 0.93, heroZ - Math.sin(heroYaw) * 0.26];
      const firing = previous.aimKick > 0;
      setTiltedPose(transformManager, drawnWeapon === 'pulse' ? blasterEntity : scatterEntity,
        palm[0], palm[1], palm[2], firing ? previous.pulseYaw : heroYaw, firing ? -0.08 : 0.45);
    }
    previous.peopleTime += dt;
    if (previous.peopleTime >= 1 / 20) {
      const peopleDt = Math.floor(previous.peopleTime * 20) / 20;
      previous.peopleTime %= 1 / 20;
      for (let index = 0; index < characterSet.people.length; index += 1) {
        const person = characterSet.people[index];
        const pose = people[index];
        updatePerson(pose, index, peopleDt, focusX, focusZ, world.walking && !world.swimming, world.sprinting || !world.walking);
        const dx = pose.x - focusX;
        const dz = pose.z - focusZ;
        const nearby = dx * dx + dz * dz < 40 * 40;
        if (nearby) {
          if (pose.down > 0) {
            const fall = Math.min(1, (KNOCKDOWN_SECONDS - pose.down) / 0.24, pose.down / 0.64);
            setTiltedPose(transformManager, person.entity, pose.x, 0.18 + 0.14 * fall, pose.z, pose.yaw,
              -fall * 1.48, fall * 0.22);
            animate(person, person.idle, 0.3);
          } else {
            if (pose.recoil > 0) setTiltedPose(transformManager, person.entity, pose.x, 0.18, pose.z, pose.yaw, -pose.recoil * 1.25);
            else setPose(transformManager, person.entity, pose.x, 0.18, pose.z, pose.yaw);
            animate(person, !pose.moving ? person.idle : pose.running ? person.run : person.walk, previous.time + 0.27 * index);
          }
        } else if (previous.peopleVisible[index]) {
          transformManager.setEntityPosition(person.entity, [pose.x, -12, pose.z], false);
        }
        previous.peopleVisible[index] = nearby;
      }
    }
    const freeLook = world.walking;
    const followYaw = freeLook ? world.walkingYaw + orbitAngle : carYaw;
    const lockStarted = !freeLook && !previous.cameraLocked;
    previous.cameraLocked = !freeLook;
    previous.cameraYaw = lockStarted ? followYaw : interpolateAngle(previous.cameraYaw, followYaw, 1 - Math.exp(-8 * dt));
    const targetPitch = freeLook ? pitch.value : 0;
    previous.cameraPitch = lockStarted ? 0 : previous.cameraPitch + (targetPitch - previous.cameraPitch) * (1 - Math.exp(-12 * dt));
    const backX = -Math.sin(previous.cameraYaw);
    const backZ = -Math.cos(previous.cameraYaw);
    const grounded = world.swimming ? city.water.surface : world.walking ? heroFloor : carFloor;
    const armed = drawnWeapon !== 'fists';
    const radius = world.walking ? (armed ? 4.05 : 5.2) + sprintBlend * 0.55 : 7.2 + Math.min(2.4, Math.abs(world.speed) * 0.041);
    const neutralElevation = armed ? 0.19 : world.walking ? 0.37 : 0.43;
    const elevation = Math.max(-0.11, Math.min(1.31, neutralElevation - previous.cameraPitch));
    const distance = radius * Math.cos(elevation);
    const aimHeight = grounded + (world.walking ? 1.22 : 0.95);
    const height = Math.max(grounded + 0.42, aimHeight + radius * Math.sin(elevation)) - aimHeight;
    let clearance = 1;
    for (let step = 1; step <= 5; step += 1) {
      const fraction = step / 5;
      if (!cameraClearance(focusX + backX * distance * fraction, aimHeight + height * fraction, focusZ + backZ * distance * fraction)) {
        clearance = Math.max(0.20, (step - 1) / 5);
        break;
      }
    }
    const blend = restarting || lockStarted || clearance < 1 ? 1 : 1 - Math.exp(-10 * dt);
    const shoulder = armed ? 0.53 * clearance : 0;
    const cameraX = focusX + backX * distance * clearance + backZ * shoulder;
    const cameraY = aimHeight + height * clearance;
    const cameraZ = focusZ + backZ * distance * clearance - backX * shoulder;
    previous.cameraX += (cameraX - previous.cameraX) * blend;
    previous.cameraY += (cameraY - previous.cameraY) * blend;
    previous.cameraZ += (cameraZ - previous.cameraZ) * blend;
    const lookAhead = armed ? 7.5 : Math.min(0.8, distance * 0.12);
    const lookUp = armed ? previous.cameraPitch * 7.5 : Math.max(0, previous.cameraPitch - 0.50) * 3.6;
    camera.lookAt(
      [previous.cameraX, previous.cameraY, previous.cameraZ],
      [focusX - backX * lookAhead, aimHeight + lookUp, focusZ - backZ * lookAhead],
      VERTICAL,
    );

    previous.hudTime += dt;
    const canInteract = !world.walking || canEnter(world);
    if (previous.hudTime >= 0.18 || world.checkpoint !== lastCheckpoint || world.mission !== lastMission
      || world.walking !== wasWalking || world.exitRequested !== wasExiting || world.steps !== lastSteps
      || hadPace !== (world.heroPace > 0.10) || couldInteract !== canInteract || wasBoosting !== world.boosting
      || wasSwimming !== world.swimming || previous.streetSoundId !== oldSoundId) {
      previous.hudTime = 0;
      publish({
        walking: world.walking,
        canInteract,
        exitRequested: world.exitRequested,
        exitBlocked: world.exitBlocked,
        x: focusX,
        z: focusZ,
        yaw: world.walking ? heroYaw : carYaw,
        carX,
        carZ,
        pace: world.heroPace,
        steps: world.steps,
        speed: world.speed,
        nitro: world.nitro,
        boosting: world.boosting,
        swimming: world.swimming,
        hit: previous.hitTime > 0,
        knockdown: previous.knockdownTime > 0,
        streetSound: previous.streetSound,
        streetSoundId: previous.streetSoundId,
        attempt: world.attempt,
        mission: world.mission,
        checkpoint: world.checkpoint,
        remaining: world.remaining,
      });
    }
  }, [cityAsset, characterSet, carEntity, markerEntity, trafficEntities, pulseEntities, rippleEntity, blasterEntity, scatterEntity, wheels,
    drawState, simulation, peopleState, trafficState, view, camera, paused, streetAction, equippedWeapon,
    attempt, interaction, stick, orbit, pitch, autoRun, throttle, brake, steerLeft, steerRight, nitro, engineLevel, transformManager, publish]);

  return (
    <FilamentView style={styles.view} enableTransparentRendering={false} renderCallback={renderFrame}>
      <Skybox colorInHex="#82b7d6" />
      <EnvironmentalLight source={{uri: 'RNF_default_env_ibl.ktx'}} intensity={24_000} />
      <Light type="directional" colorKelvin={5400} intensity={58_000} direction={[-0.55, -0.70, -0.45]} />
    </FilamentView>
  );
}

export default function CityScene(props: SceneProps) {
  return (
    <FilamentScene shadowing={false} postProcessing dynamicResolutionOptions={SCENE_RESOLUTION} antiAliasing="FXAA">
      <SceneContent {...props} />
    </FilamentScene>
  );
}

const styles = StyleSheet.create({
  view: {flex: 1},
});
