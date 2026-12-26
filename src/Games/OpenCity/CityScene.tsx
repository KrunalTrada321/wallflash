import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Platform, StyleSheet} from 'react-native';
import {
  EnvironmentalLight,
  FilamentScene,
  FilamentView,
  Skybox,
  useEntityInScene,
  useFilamentContext,
  useLightEntity,
  useModel,
  useSyncSharedValue,
  useWorkletEffect,
  type Entity,
  type DynamicResolutionOptions,
  type FilamentInstance,
  type FilamentAsset,
  type Float3,
  type FrameInfo,
  type NameComponentManager,
  type TransformManager,
} from 'react-native-filament';
import type {SharedValue} from 'react-native-reanimated';
import {useRunOnJS, useSharedValue, type ISharedValue} from 'react-native-worklets-core';
import city from './waterfront.json';
import bikeTraffic from './bikeTraffic.json';
import {AIRPORT_PLANES, districtMall, insideDistrictMall, isPlane} from './airportDistrict';
import {BIKES, BIKE_IDS, bikeTelemetry, isBike, type BikeId} from './bikes';
import {OUTFITS, type OutfitId} from './outfits';
import supercars from './supercars.json';
import ownedCars from './ownedCars.json';
import {
  cameraClearance,
  createWorld,
  restoreLocation,
  groundHeight,
  galleriaActivity,
  galleriaHeight,
  harborAction,
  interactHarbor,
  isInsideGalleria,
  jump,
  SIMULATION_STEP,
  startCampaign,
  endCampaign,
  advanceJob,
  canAdvanceJob,
  missionCanStart,
  dispatchVehicle,
  stepWorld,
  startNitro,
  interactWithVehicle,
  restorePersonalVehicle,
  vehicleAtDoor,
  type World,
  type HarborAction,
  type HarborStage,
} from './simulation';
import {CROSSING_PEDESTRIAN, PEDESTRIAN_COUNT} from './pedestrians';
import {CAMPAIGN, PUBLIC_HELIPAD, VEHICLES, type MissionId, type VehicleId} from './campaign';
import type {OwnedPickup, SavedLocation} from './progress';
import {animationInView, CITY_LIGHTS, cityLightCycle, frameDelta, selectCrowd} from './runtime';
import {useCityPerformance} from './performance';
import {createSpatialGrid, indexPositions} from './spatialGrid';
import {ANIMAL_ROUTES, animalPose, useCityAnimals} from './CityAnimals';
import CrowdModels, {CROWD_MODEL_COUNT, CROWD_COPIES, CROWD_CAPACITY, VISIBLE_CROWD_LIMIT} from './CrowdModels';
import {
  attackPeople, COUNTER_LENGTH, PUNCH_CONTACT, createPeople, createTraffic, FIRST_PUBLIC_BIKE_INDEX, FIRST_PUBLIC_PLANE_INDEX, KNOCKDOWN_SECONDS, PUBLIC_HELICOPTER_INDEX, TRAFFIC_COUNT, TRAFFIC_ENTITY_COUNT,
  signalGreenAxis, updatePerson, updateTraffic, weaponInfo, type StreetAction, type Weapon,
} from './streetLife';

const CITY_MODEL = {uri: 'open-city/city_block.glb'};
const EXPANSION_MODEL: number = require('../../assets/game/open-city/scene/city_expansion.glb');
const STUNT_MODEL: number = require('../../assets/game/open-city/scene/stunt_ramps.glb');
const SIGNAL_MODEL: number = require('../../assets/game/open-city/scene/traffic_signals.glb');
const FLIGHT_CAPE_MODEL: number = require('../../assets/game/open-city/scene/flight_cape.glb');
const HERO_MODEL: number = require('../../assets/game/open-city/scene/player-npc-04.glb');
const CAR_MODEL = {uri: 'open-city/car.glb'};
const CHECKPOINT_MODEL = {uri: 'open-city/checkpoint.glb'};
const FLEET_MODEL = {uri: 'open-city/car_pack_fleet.glb'};
const DISTANT_FLEET_MODEL: number = require('../../assets/game/open-city/scene/traffic_distance.glb');
const BOOST_FLAME_MODEL = {uri: 'open-city/nitro_flame.glb'};
const FLEET_EXHAUST = ownedCars;
const FERRARI_EXHAUST = {exhausts: [-0.165, 0, 0.165], exhaustY: 0.33, length: 4.52};
const GUN_MODEL = {uri: 'open-city/service_rifle.glb'};
const TRACE_MODEL = {uri: 'open-city/shot_trace.glb'};
const FLASH_MODEL = {uri: 'open-city/shot_flash.glb'};
const RING_MODEL = {uri: 'open-city/mission_ring.glb'};
const BOAT_MODEL = {uri: 'open-city/dispatch_boat.glb'};
const HELICOPTER_MODEL = {uri: 'open-city/dispatch_helicopter.glb'};
const ROTOR_MODEL = {uri: 'open-city/helicopter_rotor.glb'};
const RIPPLE_MODEL = {uri: 'open-city/ripple.glb'};
const BIKE_MODEL: number = require('../../assets/game/open-city/scene/player_bikes.glb');
const DISTRICT_MODEL: number = require('../../assets/game/open-city/scene/westhaven.glb');
const SKY_MODEL: number = require('../../assets/game/open-city/scene/city_sky.glb');
const PASSENGER_MODEL: number = require('../../assets/game/open-city/scene/passenger_jet.glb');
const TAILDRAGGER_MODEL: number = require('../../assets/game/open-city/scene/taildragger.glb');
const PRIVATE_JET_MODEL: number = require('../../assets/game/open-city/scene/private_jet.glb');
const VERTICAL: [number, number, number] = [0, 1, 0];
const AXLE: Float3 = [1, 0, 0];
const FORWARD: Float3 = [0, 0, 1];
const SHOT_EFFECT_SECONDS = .058;
const MUZZLE_FLASH_SECONDS = .038;
const BOOST_FLAME_INSTANCES = {instanceCount: 3};
const HELICOPTER_INSTANCES = {instanceCount: 2};
const DETACHED_MODEL = {addToScene: false};
const TRAFFIC_RIDER_OUTFITS = [OUTFITS.track, OUTFITS.workwear, OUTFITS.racing];
const HERO_INSTANCES = {instanceCount: 1 + bikeTraffic.filter(bike => bike.route >= 0).length, shouldReleaseSourceData: false};
const IBL_SOURCE = {uri: 'RNF_default_env_ibl.ktx'};
const BALANCED_RESOLUTION: DynamicResolutionOptions = {
  enabled: true, homogeneousScaling: true, minScale: [0.9, 0.9], maxScale: [1, 1],
};
const PERFORMANCE_RESOLUTION: DynamicResolutionOptions = {
  ...BALANCED_RESOLUTION, minScale: [0.85, 0.85],
};
const FIXED_RESOLUTION: DynamicResolutionOptions = {enabled: false};
let nextSceneId = 0;
export const CITY_ASSET_COUNT = 24 + CROWD_MODEL_COUNT;
const noop = () => {};

export type CityFrameStats = {
  fps: number;
  p95: number;
  p99: number;
  overBudget: number;
  cpu: number;
};
export type StreetSound = 'swing' | 'punch' | 'gun' | 'splash';
export type JobCommand = {serial: number; id: MissionId | null; attempt: number; checkpoint: number; remaining: number;
  resume?: boolean; harborStage?: HarborStage};
export type VehicleCommand = {serial: number; vehicle: VehicleId; pad: number};

export type GameHud = {
  walking: boolean;
  canInteract: boolean;
  bikePickup: 'ride' | 'take' | null;
  districtMallLevel: number | null;
  vehicleLabel: string;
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
  nitroSeconds: number;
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
  missionId: MissionId | null;
  jobSerial: number;
  nearbyMission: MissionId | null;
  objectiveAction: boolean;
  vehicle: VehicleId;
  altitude: number;
  dispatchSerial: number;
  dispatchSucceeded: boolean;
  carYaw: number;
  personalVehicle: boolean;
  personalParking: {x: number; z: number} | null;
  bikeCharge: number;
  bikeSteering: number;
  health: number;
  hurt: boolean;
  recovered: number;
  roadRecoveries: number;
  activity: string;
  harborStage: HarborStage;
  harborAction: HarborAction;
  insideMall: boolean;
  upperFloor: boolean;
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
  climb: SharedValue<number>;
  nitroRequest: SharedValue<number>;
  paused: ISharedValue<boolean>;
  interaction: ISharedValue<number>;
  jobCommand: ISharedValue<JobCommand>;
  vehicleCommand: ISharedValue<string>;
  availableJobs: ISharedValue<MissionId[]>;
  initialPickup: OwnedPickup | null;
  initialLocation: SavedLocation | null;
  allowSavedVehicle: boolean;
  descend: SharedValue<number>;
  trigger: SharedValue<{held: boolean; id: number}>;
  engineLevel: ISharedValue<number>;
  streetAction: ISharedValue<StreetAction>;
  equippedWeapon: ISharedValue<Weapon>;
  equippedOutfit: OutfitId;
  harborInteraction: ISharedValue<number>;
  resumeHarborStage: HarborStage;
  performanceMode: boolean;
  renderingEnabled: boolean;
  onHud: (hud: GameHud) => void;
  onReady?: () => void;
  frameStatsEnabled?: boolean;
  onFrameStats?: (stats: CityFrameStats) => void;
  onAssetsLoaded: (count: number) => void;
};

function setPose(manager: TransformManager, position: Float3, entity: Entity, x: number, y: number, z: number, yaw: number) {
  'worklet';
  position[0] = x;
  position[1] = y;
  position[2] = z;
  manager.setEntityRotation(entity, yaw, VERTICAL, false);
  manager.setEntityPosition(entity, position, true);
}

function setTiltedPose(manager: TransformManager, position: Float3, entity: Entity, x: number, y: number, z: number, yaw: number, tilt: number, roll = 0) {
  'worklet';
  position[0] = x;
  position[1] = y;
  position[2] = z;
  manager.setEntityRotation(entity, tilt, AXLE, false);
  if (roll) manager.setEntityRotation(entity, roll, FORWARD, true);
  manager.setEntityRotation(entity, yaw, VERTICAL, true);
  manager.setEntityPosition(entity, position, true);
}

function interpolateAngle(from: number, to: number, amount: number) {
  'worklet';
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * amount;
}

type Actor = {entity: Entity; animator: ReturnType<FilamentInstance['createAnimator']>; idle: number; walk: number; run: number;
  walkDuration: number; runDuration: number; jump: number; jumpDuration: number; punch: number; punchDuration: number;
  jab: number; cross: number; guard: number; down: number; fly: number; recoil: number; jabUpper: number; crossUpper: number; guardUpper: number;
  talk: number; aim: number; fire: number; ride: number; fireDuration: number};

function actor(instance: FilamentInstance, names: NameComponentManager): Actor {
  const animator = instance.createAnimator(names);
  let idle = 0;
  let walk = 0;
  let run = 0;
  let jumpClip = -1;
  let punch = -1;
  let talk = -1;
  let aim = -1;
  let fire = -1;
  let ride = -1;
  let jab = -1, cross = -1, guard = -1, down = -1, fly = -1, recoil = -1;
  let jabUpper = -1, crossUpper = -1, guardUpper = -1;
  for (let i = 0; i < animator.getAnimationCount(); i += 1) {
    const name = animator.getAnimationName(i);
    if (name.endsWith('_Idle')) idle = i;
    if (name.endsWith('_Walk')) walk = i;
    if (name.endsWith('_Run')) run = i;
    if (name.endsWith('_Jump')) jumpClip = i;
    if (name.endsWith('_Punch')) punch = i;
    if (name.endsWith('_Talk')) talk = i;
    if (name.endsWith('_Aim')) aim = i;
    if (name.endsWith('_RifleFire')) fire = i;
    if (name.endsWith('_Ride')) ride = i;
    if (name.endsWith('_BoxJab')) jab = i;
    if (name.endsWith('_BoxCross')) cross = i;
    if (name.endsWith('_BoxGuard')) guard = i;
    if (name.endsWith('_Down')) down = i;
    if (name.endsWith('_Fly')) fly = i;
    if (name.endsWith('_HitReact')) recoil = i;
    if (name.endsWith('_BoxJabUpper')) jabUpper = i;
    if (name.endsWith('_BoxCrossUpper')) crossUpper = i;
    if (name.endsWith('_BoxGuardUpper')) guardUpper = i;
  }
  return {entity: instance.getRoot(), animator, idle, walk, run, jump: jumpClip, punch, talk, aim, fire, ride,
    jab, cross, guard, down, fly, recoil, jabUpper, crossUpper, guardUpper,
    fireDuration: fire >= 0 ? animator.getAnimationDuration(fire) : 0,
    jumpDuration: jumpClip >= 0 ? animator.getAnimationDuration(jumpClip) : 0,
    punchDuration: punch >= 0 ? animator.getAnimationDuration(punch) : 0,
    walkDuration: animator.getAnimationDuration(walk), runDuration: animator.getAnimationDuration(run)};
}

function animate(actorData: Actor, clip: number, time: number, overlay = -1) {
  'worklet';
  actorData.animator.applyAnimation(clip, time);
  if (overlay >= 0) actorData.animator.applyAnimation(overlay, time);
  actorData.animator.updateBoneMatrices();
}

function createDrawState(world: World, traffic: ReturnType<typeof createTraffic>) {
  'worklet';
  let vehicleRange = 0;
  for (const car of traffic) vehicleRange = Math.max(vehicleRange, (car.length ?? 4.56) / 2 + 1.85);
  return {
    frameTime: 0,
    hudTime: 0.1,
    firstFrame: true,
    interaction: 0,
    nitroRequest: 0,
    flameCount: -1,
    aspect: 0,
    lens: 28,
    targetLens: 28,
    marker: '',
    ring: '',
    serial: 0,
    dispatchSerial: 0,
    lastVehicleCommand: '',
    dispatchSucceeded: false,
    nearbyMission: null as MissionId | null,
    scanIn: 0,
    harborInteraction: 0,
    heroX: world.heroX,
    heroZ: world.heroZ,
    heroYaw: world.heroYaw,
    carX: world.carX,
    carZ: world.carZ,
    carYaw: world.carYaw,
    altitude: world.altitude,
    roadY: world.roadY,
    roadPitch: world.roadPitch,
    cameraYaw: world.walkingYaw,
    cameraLocked: false,
    cameraPitch: 0,
    cameraX: world.heroX - Math.sin(world.walkingYaw) * 6,
    cameraY: 4,
    cameraZ: world.heroZ - Math.cos(world.walkingYaw) * 6,
    time: 0,
    position: [0, 0, 0] as Float3,
    cameraEye: [0, 0, 0] as Float3,
    cameraTarget: [0, 0, 0] as Float3,
    peopleTime: 0.04,
    animalTick: -1,
    animalsVisible: ANIMAL_ROUTES.map(() => false),
    slowFrames: 0,
    smoothFrames: 0,
    reduceDetail: false,
    peopleTick: 0,
    crowdFrameTime: 1 / 60,
    crowdLimit: VISIBLE_CROWD_LIMIT,
    peopleVisible: Array<boolean>(PEDESTRIAN_COUNT).fill(false),
    peopleSlots: Array<number>(CROWD_CAPACITY).fill(-2),
    crowdCandidates: Array<number>(CROWD_CAPACITY).fill(-1),
    crowdDistances: Array<number>(CROWD_CAPACITY).fill(Infinity),
    peopleUpdatedAt: Array<number>(PEDESTRIAN_COUNT).fill(0),
    peopleAnimated: Array<number>(CROWD_CAPACITY).fill(-1),
    peopleAnimationTime: Array<number>(CROWD_CAPACITY).fill(0),
    crowdAnimationCursor: 0,
    crowdAttached: Array<boolean>(CROWD_CAPACITY).fill(false),
    districtAttached: false,
    airportPlanesAttached: false,
    peopleGrid: createSpatialGrid(),
    trafficGrid: createSpatialGrid(),
    vehicleRange,
    warmupFrames: 0,
    frameSamples: Array<number>(120).fill(0),
    frameSampleCount: 0,
    frameCpuTotal: 0,
    renderTick: -1,
    peopleRenderY: Array<number>(CROWD_CAPACITY).fill(0),
    peopleTransforms: Array.from({length: CROWD_CAPACITY}, () => ({index: -1, x: 0, z: 0, yaw: 0})),
    trafficVisible: Array<boolean>(TRAFFIC_ENTITY_COUNT).fill(true),
    trafficLowDetail: Array<boolean>(TRAFFIC_ENTITY_COUNT).fill(false),
    trafficRenderX: Array<number>(TRAFFIC_ENTITY_COUNT).fill(NaN),
    trafficRenderZ: Array<number>(TRAFFIC_ENTITY_COUNT).fill(NaN),
    trafficRenderYaw: Array<number>(TRAFFIC_ENTITY_COUNT).fill(NaN),
    trafficRenderLean: Array<number>(TRAFFIC_ENTITY_COUNT).fill(NaN),
    trainerAltitude: -1,
    trafficTime: 0,
    signalAxes: [-2, -2],
    lightingPhase: -1,
    lightingBlend: -1,
    nightSky: undefined as boolean | undefined,
    door: -1,
    parkedBackup: null as World['trafficReturn'],
    handledAction: 0,
    handledTrigger: 0,
    punchTime: 0,
    attackBuffer: 0,
    meleeImpactIn: 0,
    punchYaw: world.heroYaw,
    leftPunch: false,
    boxingTime: 0,
    jumpTime: 0,
    jumpHeld: false,
    jumpHoldTime: 0,
    capeVisible: false,
    attackCooldown: 0,
    hitTime: 0,
    knockdownTime: 0,
    aimKick: 0,
    health: 200,
    hurtTime: 0,
    healDelay: 0,
    recovered: 0,
    rotorAngle: 0,
    mainRotorVisible: true,
    visibleWeapon: 'fists' as Weapon,
    weaponsPlaced: false,
    heroLean: 0,
    lastHeroHeading: world.heroYaw,
    streetSound: 'punch' as StreetSound,
    streetSoundId: 0,
    pulseTime: 0,
    shotEndX: 0,
    shotEndY: 0,
    shotEndZ: 0,
    pulseYaw: 0,
    shotPitch: 0,
    effectVisible: true,
    flashVisible: true,
    rippleTime: 0,
    rippleX: 0,
    rippleZ: 0,
    rippleVisible: true,
    renderedWalking: false,
    carPlaced: false,
    visibleBikeRider: 'unplaced',
    visibleCar: 'ferrari' as VehicleId,
    vehicleModelsPlaced: false,
    renderedAltitude: 0,
    renderedRoll: 0,
    renderedPitch: 0,
    renderedCarX: 0,
    renderedCarZ: 0,
    renderedCarYaw: 0,
    wheelSpin: 0,
    wheelSteer: 0,
    heroClip: -1,
    previousClip: -1,
    previousClipTime: 0,
    heroClipTime: 0,
    heroBlend: 1,
  };
}

type SimulationState = {
  world: World;
  people: ReturnType<typeof createPeople>;
  traffic: ReturnType<typeof createTraffic>;
};
type SceneState = SimulationState & {draw: ReturnType<typeof createDrawState>};

function sceneStates() {
  'worklet';
  const runtime = globalThis as typeof globalThis & {openCitySceneStates?: Map<number, SceneState>};
  return runtime.openCitySceneStates ??= new Map<number, SceneState>();
}

function SceneContent(props: SceneProps) {
  const [sceneId] = useState(() => nextSceneId++);
  const {engine, camera, view, scene, renderer, transformManager,
    renderableManager, nameComponentManager, lightManager} = useFilamentContext();
  const sun = useLightEntity(lightManager, {
    type: 'directional', intensity: CITY_LIGHTS[0].intensity, direction: [-0.62, -0.62, -0.48],
  });
  useEntityInScene(scene, sun);
  useWorkletEffect(() => {
    'worklet';
    // Fleet copies and parked bikes share geometry and materials in their GLBs.
    engine.setAutomaticInstancingEnabled(true);
  });
  const cityModel = useModel(CITY_MODEL);
  const expansionModel = useModel(EXPANSION_MODEL);
  const stuntModel = useModel(STUNT_MODEL);
  const signalModel = useModel(SIGNAL_MODEL);
  const districtModel = useModel(DISTRICT_MODEL, DETACHED_MODEL);
  const skyModel = useModel(SKY_MODEL);
  const passengerModel = useModel(PASSENGER_MODEL, DETACHED_MODEL);
  const taildraggerModel = useModel(TAILDRAGGER_MODEL, DETACHED_MODEL);
  const privateJetModel = useModel(PRIVATE_JET_MODEL, DETACHED_MODEL);
  const animals = useCityAnimals(nameComponentManager);
  const capeModel = useModel(FLIGHT_CAPE_MODEL, {addToScene: false});
  const heroModel = useModel(HERO_MODEL, HERO_INSTANCES);
  const [crowdAssets, setCrowdAssets] = useState<(FilamentAsset | undefined)[]>(() => Array(CROWD_MODEL_COUNT).fill(undefined));
  const registerCrowd = useCallback((index: number, asset: FilamentAsset | undefined) => {
    setCrowdAssets(current => {
      if (current[index] === asset) return current;
      const next = current.slice();
      next[index] = asset;
      return next;
    });
  }, []);
  const bikeModel = useModel(BIKE_MODEL);
  const bikeAsset = bikeModel.state === 'loaded' ? bikeModel.asset : undefined;
  const bikeParts = useMemo(() => {
    if (!bikeAsset) return undefined;
    const result = BIKE_IDS.map(id => ({id, body: bikeAsset.getFirstEntityByName(id), rider: bikeAsset.getFirstEntityByName(id + '_rider')}));
    if (result.some(item => !item.body || !item.rider)) return undefined;
    return result;
  }, [bikeAsset]);
  const car = useModel(CAR_MODEL);
  const marker = useModel(CHECKPOINT_MODEL);
  const fleet = useModel(FLEET_MODEL);
  const distantFleet = useModel(DISTANT_FLEET_MODEL);
  const boostFlame = useModel(BOOST_FLAME_MODEL, BOOST_FLAME_INSTANCES);
  const gun = useModel(GUN_MODEL);
  const trace = useModel(TRACE_MODEL);
  const flash = useModel(FLASH_MODEL);
  const ring = useModel(RING_MODEL);
  const boat = useModel(BOAT_MODEL);
  const helicopter = useModel(HELICOPTER_MODEL, HELICOPTER_INSTANCES);
  const rotor = useModel(ROTOR_MODEL, HELICOPTER_INSTANCES);
  const rippleModel = useModel(RIPPLE_MODEL);
  const cityAsset = cityModel.state === 'loaded' ? cityModel.asset : undefined;
  const hiddenBuildings = useMemo(() => {
    if (!cityAsset) return undefined;
    const entities: Entity[] = [];
    for (let i = 1; i <= 49; i += 1) {
      if ((i - 1) % 3 === 0) continue;
      const entity = cityAsset.getFirstEntityByName('District building ' + i);
      if (entity) entities.push(entity);
    }
    return entities;
  }, [cityAsset]);
  useWorkletEffect(() => {
    'worklet';
    if (!hiddenBuildings || hiddenBuildings.length === 0) return;
    transformManager.openLocalTransformTransaction();
    try {
      for (const entity of hiddenBuildings) {
        transformManager.setEntityScale(entity, [0, 0, 0], false);
        transformManager.setEntityPosition(entity, [0, -500, 0], false);
      }
    } finally {
      transformManager.commitLocalTransformTransaction();
    }
  });
  const expansionAsset = expansionModel.state === 'loaded' ? expansionModel.asset : undefined;
  const stuntAsset = stuntModel.state === 'loaded' ? stuntModel.asset : undefined;
  const districtAsset = districtModel.state === 'loaded' ? districtModel.asset : undefined;
  const escalatorBelts = useMemo(() => districtAsset && Array.from({length: districtMall.floors - 1}, (_, level) => ({
    up: districtAsset.getFirstEntityByName('escalator_up_' + level),
    down: districtAsset.getFirstEntityByName('escalator_down_' + level),
  })), [districtAsset]);
  const skyAsset = skyModel.state === 'loaded' ? skyModel.asset : undefined;
  const skyDay = useMemo(() => skyAsset?.getFirstEntityByName('sky_day'), [skyAsset]);
  const skyNight = useMemo(() => skyAsset?.getFirstEntityByName('sky_night'), [skyAsset]);
  const skyDome = useMemo(() => skyAsset?.getFirstEntityByName('sky_dome'), [skyAsset]);
  const signalAsset = signalModel.state === 'loaded' ? signalModel.asset : undefined;
  const signalLamps = useMemo(() => signalAsset && [0, 1].map(group =>
    [0, 1].map(axis => ({
      red: signalAsset.getFirstEntityByName(`signal_${group}_${axis}_red`),
      green: signalAsset.getFirstEntityByName(`signal_${group}_${axis}_green`),
    }))), [signalAsset]);
  const passengerAsset = passengerModel.state === 'loaded' ? passengerModel.asset : undefined;
  const taildraggerAsset = taildraggerModel.state === 'loaded' ? taildraggerModel.asset : undefined;
  const privateJetAsset = privateJetModel.state === 'loaded' ? privateJetModel.asset : undefined;
  const passengerJet = passengerModel.state === 'loaded' ? passengerModel.rootEntity : undefined;
  const taildragger = taildraggerModel.state === 'loaded' ? taildraggerModel.rootEntity : undefined;
  const privateJet = privateJetModel.state === 'loaded' ? privateJetModel.rootEntity : undefined;
  const capeAsset = capeModel.state === 'loaded' ? capeModel.asset : undefined;
  const capeEntity = capeModel.state === 'loaded' ? capeModel.rootEntity : undefined;
  const carAsset = car.state === 'loaded' ? car.asset : undefined;
  const heroAsset = heroModel.state === 'loaded' ? heroModel.asset : undefined;
  const heroInstances = useMemo(() => heroAsset?.getAssetInstances().map(instance => {
    const entities = instance.getEntities();
    const named = (name: string) => entities.find(entity => nameComponentManager.getEntityName(entity) === name);
    return {
      instance, body: named('BaseHuman'), hand: named('Palm.R'),
      accessories: [named('Sunglasses'), named('Gold curb chain')],
    };
  }), [heroAsset, nameComponentManager]);
  const player = heroInstances?.[0];
  const trafficRiders = useMemo(() => {
    if (!heroInstances) return undefined;
    let nextInstance = 1;
    return bikeTraffic.map(bike => {
      if (bike.route < 0) return null;
      const part = heroInstances[nextInstance];
      const outfit = TRAFFIC_RIDER_OUTFITS[(nextInstance - 1) % TRAFFIC_RIDER_OUTFITS.length];
      nextInstance += 1;
      return {...part, outfit, actor: actor(part.instance, nameComponentManager)};
    });
  }, [heroInstances, nameComponentManager]);
  const {shirt, pants, accessories} = OUTFITS[props.equippedOutfit ?? 'original'];
  useWorkletEffect(() => {
    'worklet';
    if (!player) return;
    const body = player.body;
    if (body) {
      // Keep these primitive slots in sync with the character rigging script.
      renderableManager.getMaterialInstanceAt(body, 1).setFloat4Parameter('baseColorFactor', shirt);
      renderableManager.getMaterialInstanceAt(body, 2).setFloat4Parameter('baseColorFactor', pants);
    }
    for (const entity of player.accessories) {
      if (entity) {
        if (accessories) scene.addEntity(entity);
        else scene.removeEntity(entity);
      }
    }
  });
  useWorkletEffect(() => {
    'worklet';
    if (!trafficRiders) return;
    for (const rider of trafficRiders) {
      if (!rider) continue;
      if (rider.body) {
        renderableManager.getMaterialInstanceAt(rider.body, 1).setFloat4Parameter('baseColorFactor', rider.outfit.shirt);
        renderableManager.getMaterialInstanceAt(rider.body, 2).setFloat4Parameter('baseColorFactor', rider.outfit.pants);
      }
      for (const entity of rider.accessories) if (entity) scene.removeEntity(entity);
      if (rider.actor.ride >= 0) animate(rider.actor, rider.actor.ride, 0);
    }
  });
  const carEntity = car.state === 'loaded' ? car.rootEntity : undefined;
  const markerEntity = marker.state === 'loaded' ? marker.rootEntity : undefined;
  const traceEntity = trace.state === 'loaded' ? trace.rootEntity : undefined;
  const flashEntity = flash.state === 'loaded' ? flash.rootEntity : undefined;
  const ringEntity = ring.state === 'loaded' ? ring.rootEntity : undefined;
  const rippleEntity = rippleModel.state === 'loaded' ? rippleModel.rootEntity : undefined;
  const gunEntity = gun.state === 'loaded' ? gun.rootEntity : undefined;
  const boatEntity = boat.state === 'loaded' ? boat.rootEntity : undefined;
  const helicopterAsset = helicopter.state === 'loaded' ? helicopter.asset : undefined;
  const rotorAsset = rotor.state === 'loaded' ? rotor.asset : undefined;
  const helicopterParts = useMemo(() => {
    if (!helicopterAsset || !rotorAsset) return undefined;
    const bodies = helicopterAsset.getAssetInstances();
    const rotors = rotorAsset.getAssetInstances();
    return {personal: bodies[0].getRoot(), trainer: bodies[1].getRoot(), mainRotor: rotors[0].getRoot(), trainerRotor: rotors[1].getRoot()};
  }, [helicopterAsset, rotorAsset]);
  const helicopterEntity = helicopterParts?.personal;
  const fleetAsset = fleet.state === 'loaded' ? fleet.asset : undefined;
  const distantFleetAsset = distantFleet.state === 'loaded' ? distantFleet.asset : undefined;
  const distantTraffic = useMemo(() => distantFleetAsset &&
    supercars.map(({id}) => distantFleetAsset.getFirstEntityByName(id)), [distantFleetAsset]);
  const flameAsset = boostFlame.state === 'loaded' ? boostFlame.asset : undefined;
  const flames = useMemo(() => flameAsset?.getAssetInstances().map(instance => instance.getRoot()), [flameAsset]);
  const fleetRigs = useMemo(() => {
    if (!fleetAsset) return undefined;
    const loadRig = (name: string) => {
      const entity = fleetAsset.getFirstEntityByName(name);
      if (!entity) return null;
      const wheels = ['fl', 'fr', 'rl', 'rr'].flatMap((corner, index) => {
        const turn = fleetAsset.getFirstEntityByName(name + '_' + corner + '_turn');
        const spin = fleetAsset.getFirstEntityByName(name + '_' + corner + '_spin');
        if (!turn || !spin) return [];
        return [{turn, spin, front: index < 2, origin: transformManager.getTransform(turn).translation}];
      });
      return {entity, wheels};
    };
    const traffic = supercars.map(spec => loadRig(spec.id));
    const apex = loadRig('owned_apex');
    const touring = loadRig('owned_touring');
    const pickup = loadRig('owned_pickup');
    if (!apex || !touring || !pickup || traffic.some(rig => !rig)) return undefined;
    return {apex, touring, pickup, traffic: traffic.filter((rig): rig is NonNullable<typeof rig> => rig !== null)};
  }, [fleetAsset, transformManager]);
  const vehicleEntities = useMemo(() => {
    if (!bikeParts || !carEntity || !fleetRigs || !boatEntity || !helicopterEntity || !passengerJet || !taildragger || !privateJet) return undefined;
    const bikeEntities = Object.fromEntries(bikeParts.map(part => [part.id, part.body!])) as Record<BikeId, Entity>;
    return {...bikeEntities, ferrari: carEntity, touring: fleetRigs.touring.entity,
      pickup: fleetRigs.pickup.entity, apex: fleetRigs.apex.entity, boat: boatEntity, helicopter: helicopterEntity,
      passengerJet, taildragger, privateJet};
  }, [bikeParts, boatEntity, carEntity, fleetRigs, helicopterEntity, passengerJet, taildragger, privateJet]);
  const trafficBikeBodies = useMemo(() => {
    if (!bikeAsset) return undefined;
    const bodies = bikeTraffic.map(({model}) => bikeAsset.getFirstEntityByName(model));
    return bodies.every((body): body is Entity => body != null) ? bodies : undefined;
  }, [bikeAsset]);
  const trafficEntities = useMemo(() => {
    if (!fleetRigs || !helicopterParts || !trafficBikeBodies || !vehicleEntities) return undefined;
    return [...fleetRigs.traffic.map(rig => rig.entity), helicopterParts.trainer, ...trafficBikeBodies,
      ...AIRPORT_PLANES.map(({vehicle}) => vehicleEntities[vehicle])];
  }, [fleetRigs, helicopterParts, trafficBikeBodies, vehicleEntities]);
  const assetsLoaded = [bikeAsset, cityAsset, expansionAsset, stuntAsset, signalAsset, carAsset, ...crowdAssets, heroAsset, markerEntity,
    fleetAsset, flameAsset, gunEntity, traceEntity, flashEntity, rippleEntity, ringEntity,
    boatEntity, helicopterAsset, rotorAsset, districtAsset, skyAsset, passengerJet, taildragger, privateJet, distantFleetAsset].filter(Boolean).length;
  const {onAssetsLoaded} = props;
  useEffect(() => onAssetsLoaded(assetsLoaded), [assetsLoaded, onAssetsLoaded]);
  const characterSet = useMemo(() => {
    if (!player || crowdAssets.some(asset => !asset)) return undefined;
    const models = crowdAssets.map(asset => asset!.getAssetInstances().map(item => ({
      ...actor(item, nameComponentManager), entities: item.getEntities(),
    })));
    const hero = actor(player.instance, nameComponentManager);
    const people: typeof models[number] = [];
    for (let copy = 0; copy < CROWD_COPIES; copy += 1) {
      for (const model of models) people.push(model[copy]);
    }
    return {hero, people, hand: player.hand};
  }, [crowdAssets, player, nameComponentManager]);
  const wheels = useMemo(() => {
    if (!carAsset) return [];
    return ['fl', 'fr', 'rl', 'rr'].flatMap((suffix, index) => {
      const turn = carAsset.getFirstEntityByName(`steer_${suffix}`);
      const spin = carAsset.getFirstEntityByName(`spin_${suffix}`);
      if (!turn || !spin) return [];
      return [{turn, spin, front: index < 2, origin: transformManager.getTransform(turn).translation}];
    });
  }, [carAsset, transformManager]);
  const [initialState] = useState(() => {
    const world = createWorld(props.resumeHarborStage, props.initialPickup);
    if (props.initialLocation) restoreLocation(world, props.initialLocation, props.allowSavedVehicle);
    return JSON.stringify({world, people: createPeople(), traffic: createTraffic()} satisfies SimulationState);
  });
  useWorkletEffect(() => {
    'worklet';
    // Parsing here gives the render runtime ordinary JS objects without shared-value proxies.
    const state = JSON.parse(initialState) as SimulationState;
    sceneStates().set(sceneId, {...state, draw: createDrawState(state.world, state.traffic)});
    return () => {
      'worklet';
      sceneStates().delete(sceneId);
    };
  });
  const stick = useSyncSharedValue(props.joystick);
  const orbit = useSyncSharedValue(props.orbit);
  const pitch = useSyncSharedValue(props.pitch);
  const autoRun = useSyncSharedValue(props.autoRun);
  const throttle = useSyncSharedValue(props.throttle);
  const brake = useSyncSharedValue(props.brake);
  const steerLeft = useSyncSharedValue(props.steerLeft);
  const steerRight = useSyncSharedValue(props.steerRight);
  const climb = useSyncSharedValue(props.climb);
  const nitroRequest = useSyncSharedValue(props.nitroRequest);
  const descend = useSyncSharedValue(props.descend);
  const trigger = useSyncSharedValue(props.trigger);
  const {paused, interaction, jobCommand, vehicleCommand, availableJobs, engineLevel, streetAction, equippedWeapon,
    harborInteraction, performanceMode, onHud, renderingEnabled,
    onReady = noop, frameStatsEnabled = false, onFrameStats = noop} = props;
  const publish = useRunOnJS(onHud, [onHud]);
  const publishReady = useRunOnJS(onReady, [onReady]);
  const publishStats = useRunOnJS(onFrameStats, [onFrameStats]);
  const resetFrame = useSharedValue(true);
  const clearSurface = useSharedValue(true);
  useEffect(() => {
    resetFrame.value = true;
    clearSurface.value = true;
  }, [renderingEnabled, resetFrame, clearSurface]);

  const canRender = !!(cityAsset && expansionAsset && stuntAsset && districtAsset && characterSet && vehicleEntities && distantTraffic &&
    fleetRigs && flames && markerEntity && trafficEntities && trafficRiders && helicopterParts &&
    traceEntity && flashEntity && rippleEntity && gunEntity && ringEntity);
  const renderFrame = useCallback(({timeSinceLastFrame}: FrameInfo) => {
    'worklet';
    if (!canRender || !characterSet || !vehicleEntities || !fleetRigs || !flames || !markerEntity ||
      !trafficEntities || !distantTraffic || !trafficRiders || !helicopterParts || !traceEntity || !flashEntity ||
      !rippleEntity || !gunEntity || !ringEntity) {
      return false;
    }
    // The render runtime keeps the simulation alive when the native surface is recreated.
    const localState = sceneStates().get(sceneId);
    if (!localState) return false;
    const {draw: previous, world, people, traffic} = localState;
    const aspect = view.getAspectRatio();
    if (!(aspect > 0)) {
      return false;
    }
    const newSurface = clearSurface.value;
    if (newSurface) {
      renderer.setClearContent(true);
      clearSurface.value = false;
    }
    if (aspect !== previous.aspect) {
      camera.setLensProjection(previous.lens, aspect, 0.36, 620);
      previous.aspect = aspect;
    }
    const stopped = paused.value;
    if (!stopped) previous.warmupFrames = 4;
    const measure = frameStatsEnabled && !stopped && !resetFrame.value && timeSinceLastFrame > 0 &&
      Number.isFinite(timeSinceLastFrame);
    const cpuStart = measure ? performance.now() : 0;
    if (!measure) {
      previous.frameSampleCount = 0;
      previous.frameCpuTotal = 0;
    }
    if (stopped && !previous.firstFrame) {
      previous.frameTime = 0;
      resetFrame.value = true;
      previous.nitroRequest = nitroRequest.value;
      previous.handledAction = streetAction.value.id;
      previous.handledTrigger = trigger.value.id;
      previous.harborInteraction = harborInteraction.value;
      // Present the spawn view behind the loading screen before releasing controls.
      // The previous callback has already submitted its draw when this callback runs.
      if (previous.warmupFrames < 4) {
        previous.warmupFrames += 1;
        if (previous.warmupFrames === 4) publishReady();
        return;
      }
      // Redraw the frozen scene once when the surface is replaced under an overlay.
      return newSurface ? undefined : false;
    }

    const dt = frameDelta(timeSinceLastFrame, stopped || resetFrame.value);
    if (resetFrame.value || dt === 0) previous.frameTime = 0;
    resetFrame.value = false;
    // Reduce distant work after sustained slow frames.
    if (dt > 1 / 50) {
      previous.slowFrames += dt;
      previous.smoothFrames = 0;
      if (previous.slowFrames > 0.9) previous.reduceDetail = true;
    } else {
      previous.slowFrames = Math.max(0, previous.slowFrames - dt * 0.25);
      if (dt > 0 && dt <= 1 / 55) previous.smoothFrames += dt;
      else previous.smoothFrames = 0;
      if (previous.smoothFrames > 10) previous.reduceDetail = false;
    }
    const lowerDetail = performanceMode || previous.reduceDetail;
    const backgroundStride = 12;
    const wasHurt = previous.hurtTime > 0;
    previous.hurtTime = Math.max(0, previous.hurtTime - dt);
    previous.healDelay = Math.max(0, previous.healDelay - dt);
    if (previous.healDelay === 0) previous.health = Math.min(200, previous.health + 12 * dt);
    previous.time += dt;
    const animationTick = Math.floor(previous.time * 60);
    const lastAnimationTick = previous.renderTick;
    previous.renderTick = animationTick;
    previous.attackBuffer = Math.max(0, previous.attackBuffer - dt);
    const meleeBefore = previous.meleeImpactIn;
    previous.meleeImpactIn = Math.max(0, previous.meleeImpactIn - dt);
    const meleeImpactDue = meleeBefore > 0 && previous.meleeImpactIn === 0;
    previous.attackCooldown = Math.max(0, previous.attackCooldown - dt);
    previous.hitTime = Math.max(0, previous.hitTime - dt);
    previous.knockdownTime = Math.max(0, previous.knockdownTime - dt);
    previous.aimKick = Math.max(0, previous.aimKick - dt);
    previous.punchTime = Math.max(0, previous.punchTime - dt);
    previous.boxingTime = Math.max(0, previous.boxingTime - dt);
    previous.jumpTime = Math.max(0, previous.jumpTime - dt);
    previous.pulseTime = Math.max(0, previous.pulseTime - dt);
    previous.rippleTime = Math.max(0, previous.rippleTime - dt);
    const command = jobCommand.value;
    const serializedRequest = vehicleCommand.value;
    const switching = interaction.value !== previous.interaction;
    const restarting = command.serial !== previous.serial;
    const dispatching = !stopped && serializedRequest !== '' && serializedRequest !== previous.lastVehicleCommand;
    const publicVehicleDistance = world.trafficSeat >= PUBLIC_HELICOPTER_INDEX && world.walking
      ? Math.hypot(world.heroX - world.carX, world.heroZ - world.carZ) : 0;
    const publicVehicleReleased = publicVehicleDistance > 60 || world.trafficSeat === PUBLIC_HELICOPTER_INDEX &&
      (publicVehicleDistance > 48 || publicVehicleDistance > 18 && Math.hypot(world.heroX - PUBLIC_HELIPAD.x, world.heroZ - PUBLIC_HELIPAD.z) < 11);
    if (publicVehicleReleased) restorePersonalVehicle(world, traffic);
    if (previous.health === 0) {
      world.heroX = city.spawn.x;
      world.heroZ = city.spawn.z;
      world.stride = 0;
      world.heroPace = 0;
      world.lift = 0;
      world.verticalSpeed = 0;
      world.leapSpeed = 0;
      previous.heroX = world.heroX;
      previous.heroZ = world.heroZ;
      previous.health = 200;
      previous.recovered += 1;
      for (const person of people) {
        person.windup = 0;
        person.defend = 0;
      }
    }
    if (restarting) {
      previous.serial = command.serial;
      if (command.id && (command.resume || missionCanStart(world, command.id))) {
        if (world.trafficSeat >= 0) {
          if (!world.walking) {
            world.heroX = world.carX;
            world.heroZ = world.carZ;
            world.walking = true;
          }
          restorePersonalVehicle(world, traffic);
        }
        startCampaign(world, command.id, command.attempt, command.checkpoint, command.remaining, command.resume);
        const saved = props.initialLocation;
        if (command.resume && saved && (!CAMPAIGN[command.id].loaner || saved.walking || saved.vehicle === world.vehicle))
          restoreLocation(world, saved, props.allowSavedVehicle || !!world.loanerReturn);
      } else if (!command.id) {
        if (world.loanerReturn && isPlane(world.vehicle)) restorePersonalVehicle(world, traffic);
        endCampaign(world, command.harborStage);
      }
    } else if (switching) {
      interactWithVehicle(world, traffic);
    }
    if (dispatching) {
      const request = JSON.parse(serializedRequest) as VehicleCommand;
      previous.lastVehicleCommand = serializedRequest;
      previous.dispatchSerial = request.serial;
      previous.dispatchSucceeded = dispatchVehicle(world, request.vehicle, traffic, request.pad);
    }
    const boostRequest = nitroRequest.value;
    if (boostRequest !== previous.nitroRequest) {
      previous.nitroRequest = boostRequest;
      if (!switching && !restarting && !dispatching) startNitro(world);
    }
    if (restarting || switching || dispatching || publicVehicleReleased) {
      previous.carPlaced = false;
      previous.interaction = interaction.value;
      previous.hudTime = 0.1;
      previous.heroX = world.heroX;
      previous.heroZ = world.heroZ;
      previous.heroYaw = world.heroYaw;
      previous.carX = world.carX;
      previous.carZ = world.carZ;
      previous.carYaw = world.carYaw;
      previous.altitude = world.altitude;
      previous.roadY = world.roadY + world.roadSuspension;
      previous.roadPitch = world.roadPitch;
    }

    const input = stick.value;
    const orbitAngle = orbit.value;
    const gas = throttle.value;
    const reverse = brake.value;
    const steeringInput = steerRight.value - steerLeft.value;
    const lifting = climb.value > 0;
    const continuousRun = autoRun.value;
    if (world.walking && lifting && !previous.jumpHeld && jump(world, world.walkingYaw + orbitAngle)) previous.jumpTime = 1;
    previous.jumpHeld = lifting;
    previous.jumpHoldTime = world.walking && lifting ? previous.jumpHoldTime + dt : 0;
    const level = engineLevel.value;
    const wasWalking = world.walking;
    const wasSwimming = world.swimming;
    const oldSoundId = previous.streetSoundId;
    const lastSteps = world.steps;
    const wasExiting = world.exitRequested;
    const hadPace = world.heroPace > 0.10;
    const lastCheckpoint = world.checkpoint;
    const lastMission = world.mission;
    const oldDoor = previous.door;
    const wasBoosting = world.boosting;
    const harborBefore = world.harborStage;
    const previousHarborAction = harborAction(world);
    const wasInsideMall = world.walking && isInsideGalleria(world.heroX, world.heroZ);
    if (harborInteraction.value !== previous.harborInteraction) {
      previous.harborInteraction = harborInteraction.value;
      if (world.missionId && world.missionId !== 'handoff') advanceJob(world);
      else interactHarbor(world);
    }
    const action = streetAction.value;
    const newAction = action.id !== previous.handledAction;
    if (newAction) {
      previous.handledAction = action.id;
      if (action.kind === 'jump' && jump(world, world.walkingYaw + orbitAngle)) previous.jumpTime = 1;
      if (action.kind === 'rest' && galleriaActivity(world) === 'cafe') previous.health = 200;
    }
    const triggerState = trigger.value;
    const wantsFire = triggerState.held || triggerState.id !== previous.handledTrigger;
    if (wantsFire) previous.handledTrigger = triggerState.id;
    const weapon = equippedWeapon.value;
    if (newAction && action.kind === 'attack' && weapon === 'fists' && action.weapon === 'fists') previous.attackBuffer = 0.18;
    const attack = weapon === 'fists' ? previous.attackBuffer > 0 : wantsFire || newAction && action.kind === 'attack' && action.weapon === weapon;
    const canFight = world.walking && !world.swimming && !wasInsideMall && world.lift < 0.4 && previous.hurtTime <= 0.21;
    const canShowGun = !(world.lift < districtMall.floors * districtMall.floorHeight && insideDistrictMall(world.heroX, world.heroZ)) &&
      !(world.lift > .45 && previous.jumpHoldTime > .22);
    if (attack && world.walking && !world.swimming && !wasInsideMall && previous.attackCooldown <= 0 &&
      (weapon === 'gun' ? canShowGun : canFight)) {
      const fists = weapon === 'fists';
      const yaw = fists ? world.heroYaw : previous.cameraYaw;
      const shotPitch = fists ? 0 : Math.max(-0.75, Math.min(0.75, previous.cameraPitch * 0.84));
      // Aim a punch now, but resolve its damage when the extended fist arrives.
      const strike = attackPeople(people, weapon, world.heroX, world.heroZ, yaw, shotPitch, world.lift, !fists);
      world.heroYaw = strike.yaw;
      previous.attackCooldown = weaponInfo[weapon].cooldown;
      previous.punchTime = fists ? COUNTER_LENGTH : 0;
      previous.attackBuffer = 0;
      if (fists) {
        previous.leftPunch = !previous.leftPunch;
        previous.punchYaw = strike.yaw;
        previous.meleeImpactIn = PUNCH_CONTACT;
        previous.boxingTime = 3;
      }
      if (!fists && strike.hit) previous.hitTime = 0.24;
      if (!fists && strike.downed) previous.knockdownTime = 0.36;
      previous.streetSound = fists ? 'swing' : 'gun';
      previous.streetSoundId += 1;
      if (!fists) {
        previous.aimKick = weaponInfo.gun.cooldown;
        previous.pulseTime = SHOT_EFFECT_SECONDS;
        previous.shotEndX = world.heroX + Math.sin(strike.yaw) * strike.range;
        previous.shotEndY = groundHeight(world.heroX, world.heroZ) + world.lift + 1.27 + Math.tan(shotPitch) * strike.range;
        previous.shotEndZ = world.heroZ + Math.cos(strike.yaw) * strike.range;
        previous.pulseYaw = strike.yaw;
        previous.shotPitch = shotPitch;
      }
    }
    if (meleeImpactDue && canFight && weapon === 'fists') {
      const strike = attackPeople(people, 'fists', world.heroX, world.heroZ, previous.punchYaw, 0, world.lift);
      if (strike.hit) {
        previous.hitTime = 0.24;
        previous.streetSound = 'punch';
        previous.streetSoundId += 1;
      }
      if (strike.downed) previous.knockdownTime = 0.36;
    }
    if (!canFight || weapon !== 'fists') previous.meleeImpactIn = 0;
    const trafficStep = 1 / 20;
    previous.trafficTime += dt;
    if (previous.trafficTime >= trafficStep || previous.firstFrame) {
      const parked = world.trafficReturn;
      while (previous.trafficTime >= trafficStep) {
        previous.trafficTime -= trafficStep;
        updateTraffic(traffic, trafficStep, world.walking ? world.heroX : world.carX, world.walking ? world.heroZ : world.carZ,
          parked ? parked.x : world.carX, parked ? parked.z : world.carZ, world.walking,
          people[CROSSING_PEDESTRIAN], people, previous.time - previous.trafficTime, previous.peopleGrid);
      }
      for (let group = 0; signalLamps && group < signalLamps.length; group += 1) {
        const greenAxis = signalGreenAxis(previous.time - previous.trafficTime, group);
        if (greenAxis === previous.signalAxes[group]) continue;
        previous.signalAxes[group] = greenAxis;
        for (let axis = 0; axis < signalLamps[group].length; axis += 1) {
          const {red, green} = signalLamps[group][axis];
          if (red) transformManager.setEntityPosition(red, [0, axis === greenAxis ? -120 : 0, 0], false);
          if (green) transformManager.setEntityPosition(green, [0, axis === greenAxis ? 0 : -120, 0], false);
        }
      }
    }
    previous.frameTime += dt;
    while (previous.frameTime >= SIMULATION_STEP) {
      previous.heroX = world.heroX;
      previous.heroZ = world.heroZ;
      previous.heroYaw = world.heroYaw;
      previous.carX = world.carX;
      previous.carZ = world.carZ;
      previous.carYaw = world.carYaw;
      previous.altitude = world.altitude;
      previous.roadY = world.roadY + world.roadSuspension;
      previous.roadPitch = world.roadPitch;
      const roadRecoveries = world.roadRecoveries;
      stepWorld(world, input.x, input.y, gas, reverse, orbitAngle, level, continuousRun, steeringInput, world.walking ? previous.jumpHoldTime > 0.22 : lifting, traffic, descend.value > 0, people);
      if (roadRecoveries !== world.roadRecoveries) {
        previous.carX = world.carX;
        previous.carZ = world.carZ;
        previous.carYaw = world.carYaw;
        previous.roadY = world.roadY;
        previous.roadPitch = world.roadPitch;
        previous.frameTime = 0;
        previous.hudTime = 0.1;
        break;
      }
      if (previous.punchTime > 0 && equippedWeapon.value === 'fists' && world.walking) world.heroYaw = previous.punchYaw;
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
    const districtInterior = world.walking && world.lift < districtMall.floors * districtMall.floorHeight && insideDistrictMall(heroX, heroZ);
    const flying = world.walking && !districtInterior && !world.swimming && world.lift > 0.45 && previous.jumpHoldTime > 0.22;
    const vehicleMode = VEHICLES[world.vehicle].mode;
    const plane = isPlane(world.vehicle);
    const altitude = previous.altitude + (world.altitude - previous.altitude) * alpha;
    const carFloor = vehicleMode === 'boat' ? city.water.surface + 0.13 + Math.sin(previous.time * 3.4) * 0.05 :
      vehicleMode === 'air' ? Math.max(0.18, groundHeight(carX, carZ)) + altitude :
        previous.roadY + (world.roadY + world.roadSuspension - previous.roadY) * alpha;
    const terrainPitch = vehicleMode === 'road' || plane ? previous.roadPitch + (world.roadPitch - previous.roadPitch) * alpha : 0;
    const focusX = world.walking ? heroX : carX;
    const focusZ = world.walking ? heroZ : carZ;
    const insideMall = world.walking && world.lift < 4 && isInsideGalleria(world.heroX, world.heroZ);
    const indoors = insideMall || districtInterior;
    const drawnWeapon = world.walking && !world.swimming && !indoors && !flying ? weapon : 'fists';
    const bodyYaw = drawnWeapon === 'gun' ? previous.cameraYaw : heroYaw;
    const roll = !world.walking && isBike(world.vehicle) ? bikeTelemetry(world.vehicle, world.speed, world.steering).lean :
      !world.walking && plane && world.altitude > 0.35 ? world.steering * 0.35 :
      !world.walking && vehicleMode === 'road' ? world.steering * Math.min(0.045, Math.abs(world.speed) * 0.002) : 0;
    const ridingBike = !world.walking && isBike(world.vehicle) ? world.vehicle : '';
    const seatedHero = Boolean(ridingBike) && hero.ride >= 0;
    const upperFloor = insideMall && galleriaHeight(world.heroX, world.heroZ) > 1.45;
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
      if (!previous.vehicleModelsPlaced || world.vehicle !== previous.visibleCar) {
        for (const [id, entity] of Object.entries(vehicleEntities)) {
          if (id !== world.vehicle && !isPlane(id)) transformManager.setEntityPosition(entity, [0, -120, 0], false);
        }
        previous.vehicleModelsPlaced = true;
        previous.visibleCar = world.vehicle;
        previous.carPlaced = false;
      }
      if (world.walking || seatedHero || previous.renderedWalking) {
        if (seatedHero) {
          setTiltedPose(transformManager, previous.position, hero.entity, carX, carFloor + 0.022, carZ, carYaw, terrainPitch, roll);
        } else if (world.swimming) {
          setTiltedPose(transformManager, previous.position, hero.entity, heroX, heroFloor + 0.46 + Math.sin(previous.time * 4) * 0.07,
            heroZ, heroYaw, 0.86);
        } else if (flying) {
          setTiltedPose(transformManager, previous.position, hero.entity, heroX, heroFloor + 0.28, heroZ, heroYaw, 1.28, previous.heroLean * 0.28);
        } else if (world.walking && sprintBlend > 0) {
          setTiltedPose(transformManager, previous.position, hero.entity, heroX, heroFloor, heroZ, bodyYaw, sprintBlend * 0.14, previous.heroLean);
        } else {
          setPose(transformManager, previous.position, hero.entity, heroX, world.walking ? heroFloor : -12, heroZ, bodyYaw);
        }
      }
      previous.renderedWalking = world.walking || seatedHero;
      if (capeAsset && capeEntity) {
        if (flying) {
          transformManager.setTransform(capeEntity, transformManager.getTransform(hero.entity));
          if (!previous.capeVisible) scene.addAssetEntities(capeAsset);
        } else if (previous.capeVisible) {
          scene.removeAssetEntities(capeAsset);
        }
        previous.capeVisible = flying;
      }
      if (bikeParts) {
        const fallback = seatedHero ? '' : ridingBike;
        if (previous.visibleBikeRider !== fallback) {
          for (const part of bikeParts) if (part.id !== fallback) transformManager.setEntityPosition(part.rider!, [0, -120, 0], false);
          previous.visibleBikeRider = fallback;
        }
        const rider = bikeParts.find(part => part.id === fallback);
        if (rider) setTiltedPose(transformManager, previous.position, rider.rider!, carX, carFloor, carZ, carYaw, terrainPitch, roll);
      }
      if (!previous.carPlaced || previous.renderedCarX !== carX || previous.renderedCarZ !== carZ ||
        previous.renderedCarYaw !== carYaw || previous.renderedAltitude !== carFloor || previous.renderedRoll !== roll || previous.renderedPitch !== terrainPitch) {
        const carEntity = world.trafficSeat >= 0 ? trafficEntities[world.trafficSeat] : vehicleEntities[world.vehicle];
        if (roll || terrainPitch) setTiltedPose(transformManager, previous.position, carEntity, carX, carFloor + 0.022, carZ, carYaw, terrainPitch, roll);
        else setPose(transformManager, previous.position, carEntity, carX, carFloor + 0.012, carZ, carYaw);
        previous.carPlaced = true;
        previous.renderedCarX = carX;
        previous.renderedCarZ = carZ;
        previous.renderedCarYaw = carYaw;
        previous.renderedAltitude = carFloor;
        previous.renderedRoll = roll;
        previous.renderedPitch = terrainPitch;
      }
      const spinning = Math.abs(world.speed) > 0.02;
      const steeringChanged = Math.abs(previous.wheelSteer - world.steering) > 0.002;
      const activeWheels = world.trafficSeat >= 0 ? fleetRigs.traffic[world.trafficSeat]?.wheels :
        world.vehicle === 'apex' ? fleetRigs.apex.wheels : world.vehicle === 'touring' ? fleetRigs.touring.wheels :
          world.vehicle === 'pickup' ? fleetRigs.pickup.wheels :
          world.vehicle === 'ferrari' ? wheels : undefined;
      if (activeWheels && (spinning || steeringChanged || switching || restarting)) {
        const radius = world.trafficSeat >= 0 ? supercars[world.trafficSeat]?.wheelRadius ?? 0.35 :
          world.vehicle === 'apex' || world.vehicle === 'touring' || world.vehicle === 'pickup' ? ownedCars[world.vehicle].wheelRadius : 0.35;
        previous.wheelSpin = (previous.wheelSpin + world.speed / radius * dt) % (Math.PI * 2);
        previous.wheelSteer = world.steering;
        for (const wheel of activeWheels) {
          if (wheel.front) setPose(transformManager, previous.position, wheel.turn, ...wheel.origin, -world.steering * 0.37);
          if (spinning) transformManager.setEntityRotation(wheel.spin, previous.wheelSpin, AXLE, false);
        }
      }
      const ports = !world.walking && world.boosting && vehicleMode === 'road'
        ? isBike(world.vehicle) ? {exhausts: [0.23], exhaustY: 0.43, length: BIKES[world.vehicle].length} :
          world.trafficSeat >= 0 ? supercars[world.trafficSeat] :
          world.vehicle === 'apex' || world.vehicle === 'touring' || world.vehicle === 'pickup' ? FLEET_EXHAUST[world.vehicle] :
            world.vehicle === 'ferrari' ? FERRARI_EXHAUST : undefined
        : undefined;
      const flameCount = ports ? ports.exhausts.length : 0;
      if (ports && flameCount) {
        const frontX = Math.sin(carYaw);
        const frontZ = Math.cos(carYaw);
        const tail = ports.length * 0.5 + 0.07;
        for (let index = 0; index < flameCount; index += 1) {
          const side = ports.exhausts[index];
          const t = previous.time + index * 0.031;
          const stretch = 1.02 + Math.sin(t * 61) * 0.28 + Math.sin(t * 113) * 0.13;
          const width = 0.77 + Math.sin(t * 73) * 0.14;
          const flame = flames[index];
          transformManager.setEntityScale(flame, [width, width, stretch], false);
          transformManager.setEntityRotation(flame, carYaw, VERTICAL, true);
          transformManager.setEntityPosition(flame,
            [carX - frontX * tail + frontZ * side, carFloor + ports.exhaustY + side * roll, carZ - frontZ * tail - frontX * side], true);
        }
      }
      if (previous.flameCount !== flameCount) {
        for (let index = flameCount; index < flames.length; index += 1) {
          transformManager.setEntityPosition(flames[index], [0, -120, 0], false);
        }
        previous.flameCount = flameCount;
      }
      const backup = world.trafficReturn;
      if (switching || restarting || dispatching || publicVehicleReleased) {
        const priorBackup = previous.parkedBackup;
        if (priorBackup && priorBackup.vehicle !== world.vehicle) {
          transformManager.setEntityPosition(vehicleEntities[priorBackup.vehicle], [0, -120, 0], false);
        }
        if (backup) {
          const seatModel = vehicleEntities[world.vehicle];
          if (world.vehicle !== backup.vehicle && !plane) transformManager.setEntityPosition(seatModel, [0, -120, 0], false);
          const ground = groundHeight(backup.x, backup.z);
          const height = VEHICLES[backup.vehicle].mode === 'boat' ? city.water.surface + 0.13 :
            backup.vehicle === 'helicopter' ? Math.max(0.18, ground) + (backup.altitude ?? 0) : ground;
          setPose(transformManager, previous.position, vehicleEntities[backup.vehicle], backup.x, height, backup.z, backup.yaw);
        }
        previous.parkedBackup = backup;
      }
      const flyingHelicopter = vehicleMode === 'air' && !world.walking;
      if (flyingHelicopter) previous.rotorAngle = (previous.rotorAngle + 24 * dt) % (Math.PI * 2);
      if (world.trafficSeat === PUBLIC_HELICOPTER_INDEX) {
        setPose(transformManager, previous.position, helicopterParts.trainerRotor, carX + Math.sin(carYaw) * 0.11, carFloor + 1.75,
          carZ + Math.cos(carYaw) * 0.11, carYaw + previous.rotorAngle);
      }
      if (vehicleMode === 'air' && world.trafficSeat < 0) {
        previous.mainRotorVisible = true;
        setPose(transformManager, previous.position, helicopterParts.mainRotor, carX + Math.sin(carYaw) * 0.11, carFloor + 1.75,
          carZ + Math.cos(carYaw) * 0.11, carYaw + previous.rotorAngle);
      } else if (backup?.vehicle === 'helicopter') {
        previous.mainRotorVisible = true;
        const height = Math.max(0.18, groundHeight(backup.x, backup.z)) + (backup.altitude ?? 0);
        setPose(transformManager, previous.position, helicopterParts.mainRotor, backup.x + Math.sin(backup.yaw) * 0.11, height + 1.75,
          backup.z + Math.cos(backup.yaw) * 0.11, backup.yaw);
      } else if (previous.mainRotorVisible) {
        transformManager.setEntityPosition(helicopterParts.mainRotor, [0, -120, 0], false);
        previous.mainRotorVisible = false;
      }
      const underLoad = lowerDetail && previous.crowdLimit <= 12;
      const roadTrafficRange = insideMall ? 34 : underLoad ? 50 : lowerDetail ? 62 : 75;
      const wheelRange = underLoad ? 12 : 18;
      for (let index = 0; index < trafficEntities.length; index += 1) {
        const entity = trafficEntities[index];
        const distantEntity = index < TRAFFIC_COUNT ? distantTraffic[index] : undefined;
        const movingCar = traffic[index];
        const rider = index >= FIRST_PUBLIC_BIKE_INDEX && index < FIRST_PUBLIC_PLANE_INDEX
          ? trafficRiders[index - FIRST_PUBLIC_BIKE_INDEX]?.actor.entity : undefined;
        if (movingCar.state === 'claimed') {
          if (distantEntity && previous.trafficLowDetail[index]) {
            transformManager.setEntityPosition(distantEntity, [0, -120, 0], false);
            previous.trafficLowDetail[index] = false;
          }
          if (rider && !Number.isNaN(previous.trafficRenderX[index])) transformManager.setEntityPosition(rider, [0, -120, 0], false);
          previous.trafficRenderX[index] = NaN;
          continue;
        }
        const range = Math.max(Math.abs(movingCar.x - focusX), Math.abs(movingCar.z - focusZ));
        const publicPlane = index >= FIRST_PUBLIC_PLANE_INDEX;
        const aircraft = index === PUBLIC_HELICOPTER_INDEX || publicPlane;
        const trafficRange = aircraft && !indoors ? (publicPlane ? 165 : 120) : roadTrafficRange;
        const nearby = range < trafficRange && (!underLoad || aircraft || range < 45 ||
          animationInView(movingCar.x, 0.8, movingCar.z, previous.cameraEye, previous.cameraTarget));
        const wasLowDetail = previous.trafficLowDetail[index];
        if (nearby) {
          // Separate entry and exit distances keep cars from flickering between models.
          const useLowDetail = distantEntity != null && range > (wasLowDetail ? (lowerDetail ? 18 : 24) : (lowerDetail ? 22 : 28));
          const switchedDetail = useLowDetail !== wasLowDetail;
          const farTrafficFrame = Math.floor((animationTick + index) / 2) !== Math.floor((lastAnimationTick + index) / 2);
          if (!switchedDetail && range > (lowerDetail ? 42 : 50) && !farTrafficFrame && previous.trafficVisible[index] &&
            Number.isFinite(previous.trafficRenderX[index])) continue;
          const advance = Math.min(movingCar.stopGap ?? Infinity, movingCar.speed * previous.trafficTime);
          const x = movingCar.x + Math.sin(movingCar.yaw) * advance;
          const z = movingCar.z + Math.cos(movingCar.yaw) * advance;
          const trainer = index === PUBLIC_HELICOPTER_INDEX;
          const height = movingCar.altitude ?? 0;
          const lean = rider && movingCar.state === 'moving' ? movingCar.lean ?? 0 : 0;
          const changed = switchedDetail || !previous.trafficVisible[index] || previous.trafficRenderX[index] !== x ||
            previous.trafficRenderZ[index] !== z || previous.trafficRenderYaw[index] !== movingCar.yaw ||
            (rider && previous.trafficRenderLean[index] !== lean) ||
            publicPlane || trainer && previous.trainerAltitude !== height;
          if (changed) {
            if (switchedDetail && distantEntity) {
              transformManager.setEntityPosition(useLowDetail ? entity : distantEntity, [0, -120, 0], false);
              previous.trafficLowDetail[index] = useLowDetail;
            }
            const ground = groundHeight(x, z);
            const floor = trainer || publicPlane ? Math.max(0.18, ground) + height : ground;
            if (rider) {
              setTiltedPose(transformManager, previous.position, entity, x, floor + 0.022, z, movingCar.yaw, 0, lean);
              setTiltedPose(transformManager, previous.position, rider, x, movingCar.state === 'moving' ? floor + 0.022 : -120,
                z, movingCar.yaw, 0, lean);
              previous.trafficRenderLean[index] = lean;
            } else setPose(transformManager, previous.position, useLowDetail && distantEntity ? distantEntity : entity,
              x, floor, z, movingCar.yaw);
            previous.trafficRenderX[index] = x;
            previous.trafficRenderZ[index] = z;
            previous.trafficRenderYaw[index] = movingCar.yaw;
            if (trainer) {
              previous.trainerAltitude = height;
              setPose(transformManager, previous.position, helicopterParts.trainerRotor, x, floor + 1.75, z + 0.11, movingCar.yaw);
            }
          }
          if (!useLowDetail && index < TRAFFIC_COUNT && movingCar.speed > 0.3 && !insideMall &&
            range < wheelRange && (!lowerDetail && range < 16 || farTrafficFrame) &&
            animationInView(x, 0.8, z, previous.cameraEye, previous.cameraTarget)) {
            const angle = ((movingCar.distance + advance) / supercars[index].wheelRadius) % (Math.PI * 2);
            for (const wheel of fleetRigs.traffic[index].wheels) {
              transformManager.setEntityRotation(wheel.spin, angle, AXLE, false);
            }
          }
        } else if (previous.trafficVisible[index]) {
          transformManager.setEntityPosition(entity, [0, -12, 0], false);
          if (distantEntity && wasLowDetail) transformManager.setEntityPosition(distantEntity, [0, -120, 0], false);
          previous.trafficLowDetail[index] = false;
          if (rider) transformManager.setEntityPosition(rider, [0, -120, 0], false);
          if (index === PUBLIC_HELICOPTER_INDEX) transformManager.setEntityPosition(helicopterParts.trainerRotor, [0, -120, 0], false);
        }
        previous.trafficVisible[index] = nearby;
      }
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

    const job = world.mission === 'running' && world.missionId ? CAMPAIGN[world.missionId] : undefined;
    const objective = job && job.objectives[world.checkpoint];
    const marker = objective ? `${world.missionId}-${world.checkpoint}` : `${world.harborStage}-${insideMall}`;
    if (marker !== previous.marker) {
      const point = objective || (world.harborStage === 'drive' ? city.harbor.bay :
            world.harborStage === 'handoff' ? insideMall ? city.harbor.counter : city.harbor.entrance : undefined);
      const size = objective ? objective.kind === 'gate' ? 1 : 0.57 : world.harborStage === 'drive' ? 0.73 : 0.38;
      transformManager.setEntityScale(markerEntity, [size, size, size], false);
      transformManager.setEntityPosition(markerEntity,
        point ? [point.x, objective && objective.mode === 'air' && objective.kind === 'gate' ? 13 :
          objective && objective.mode === 'boat' ? city.water.surface : groundHeight(point.x, point.z), point.z] : [0, -12, 0], true);
      previous.marker = marker;
    }
    previous.scanIn -= dt;
    if (previous.scanIn <= 0 || restarting || switching || dispatching || publicVehicleReleased) {
      previous.scanIn = 0.13;
      previous.door = vehicleAtDoor(world, traffic);
      let nearest: MissionId | null = null;
      let best = 42;
      if (world.mission !== 'running') {
        for (const id of availableJobs.value) {
          const point = CAMPAIGN[id].start;
          const range = Math.hypot(point.x - focusX, point.z - focusZ);
          if (range < best) {best = range; nearest = id;}
        }
      }
      previous.nearbyMission = nearest && missionCanStart(world, nearest) ? nearest : null;
      const key = nearest || '-';
      if (key !== previous.ring) {
        previous.ring = key;
        if (nearest) {
          const point = CAMPAIGN[nearest].start;
          transformManager.setEntityPosition(ringEntity, [point.x, groundHeight(point.x, point.z), point.z], false);
        } else transformManager.setEntityPosition(ringEntity, [0, -12, 0], false);
      }
    }

    if (seatedHero) {
      if (previous.heroClip !== hero.ride) {
        animate(hero, hero.ride, 0);
        previous.heroClip = hero.ride;
        previous.heroClipTime = 0;
      }
    } else if (world.walking) {
      const moving = world.heroPace > 0.10;
      const jumping = !flying && !world.swimming && world.lift > 0 && world.verticalSpeed !== 0 && hero.jump >= 0;
      const strikeClip = (previous.leftPunch ? hero.jab : hero.cross) >= 0 ? (previous.leftPunch ? hero.jab : hero.cross) : hero.punch;
      const punching = previous.punchTime > 0 && strikeClip >= 0 && !flying;
      const upperStrike = previous.leftPunch ? hero.jabUpper : hero.crossUpper;
      const movingPunch = punching && moving && upperStrike >= 0;
      const guarded = equippedWeapon.value === 'fists' && previous.boxingTime > 0 && hero.guard >= 0;
      const reacting = previous.hurtTime > 0.21 && hero.recoil >= 0 && !flying && !world.swimming && !jumping;
      const clip = reacting ? hero.recoil : flying && hero.fly >= 0 ? hero.fly : jumping ? hero.jump : punching && !movingPunch ? strikeClip : world.swimming && moving ? hero.run :
        !moving ? guarded ? hero.guard : hero.idle : sprintBlend > 0 ? hero.run : hero.walk;
      if (clip !== previous.heroClip) {
        previous.previousClip = previous.heroClip;
        previous.previousClipTime = previous.heroClipTime;
        previous.heroClip = clip;
        previous.heroClipTime = 0;
        previous.heroBlend = previous.previousClip < 0 || (clip === hero.run && previous.previousClip === hero.walk) ||
          (clip === hero.walk && previous.previousClip === hero.run) ? 1 : 0;
      }
      if (reacting) previous.heroClipTime = Math.min(0.319, (0.55 - previous.hurtTime) / 0.34 * 0.32);
      else if (flying) previous.heroClipTime += dt;
      else if (jumping) previous.heroClipTime = Math.min(hero.jumpDuration * 0.99, (1 - previous.jumpTime) * hero.jumpDuration);
      else if (punching && !movingPunch) {
        const duration = strikeClip === hero.punch ? hero.punchDuration : COUNTER_LENGTH;
        previous.heroClipTime = Math.min(duration * 0.99, (1 - previous.punchTime / COUNTER_LENGTH) * duration);
      }
      else if (world.swimming) previous.heroClipTime += dt * 0.85;
      else if (moving) previous.heroClipTime = world.gait * 0.5 * (clip === hero.run ? hero.runDuration : hero.walkDuration);
      else previous.heroClipTime += dt;
      hero.animator.applyAnimation(clip, previous.heroClipTime);
      if (previous.heroBlend < 1) {
        previous.heroBlend = Math.min(1, previous.heroBlend + dt / (punching || reacting ? 0.065 : guarded ? 0.10 : 0.18));
        previous.previousClipTime += dt;
        hero.animator.applyCrossFade(previous.previousClip, previous.previousClipTime, previous.heroBlend);
      } else if (!world.swimming && !reacting && !punching && !jumping && !flying && sprintBlend > 0 && sprintBlend < 1) {
        hero.animator.applyCrossFade(hero.walk, world.gait * 0.5 * hero.walkDuration, sprintBlend);
      }
      if (!reacting && !jumping && !flying && !world.swimming) {
        if (movingPunch) hero.animator.applyAnimation(upperStrike, Math.min(COUNTER_LENGTH * 0.999, COUNTER_LENGTH - previous.punchTime));
        else if (guarded && moving && hero.guardUpper >= 0) hero.animator.applyAnimation(hero.guardUpper, previous.time);
      }
      if (drawnWeapon === 'gun' && hero.aim >= 0) {
        const firing = previous.aimKick > 0 && hero.fire >= 0;
        const time = firing ? hero.fireDuration * (1 - previous.aimKick / weaponInfo.gun.cooldown) : 0;
        hero.animator.applyAnimation(firing ? hero.fire : hero.aim, time);
      }
      hero.animator.updateBoneMatrices();
    }
    if (!previous.weaponsPlaced || drawnWeapon !== previous.visibleWeapon) {
      if (drawnWeapon !== 'gun') transformManager.setEntityPosition(gunEntity, [0, -12, 0], false);
      previous.weaponsPlaced = true;
      previous.visibleWeapon = drawnWeapon;
    }
    const shotVisible = drawnWeapon === 'gun' && previous.pulseTime > 0;
    const flashVisible = shotVisible && SHOT_EFFECT_SECONDS - previous.pulseTime < MUZZLE_FLASH_SECONDS;
    let tracerVisible = false;
    if (drawnWeapon === 'gun') {
      const palm = characterSet.hand ? transformManager.getWorldTransform(characterSet.hand).translation :
        [heroX + Math.cos(heroYaw) * 0.26, heroFloor + 0.93, heroZ - Math.sin(heroYaw) * 0.26];
      const firing = previous.aimKick > 0;
      const barrelYaw = firing ? previous.pulseYaw : bodyYaw;
      const recoil = firing ? Math.sin(Math.PI * previous.aimKick / weaponInfo.gun.cooldown) * previous.aimKick * .65 : 0;
      const barrelPitch = firing ? previous.shotPitch + recoil : previous.cameraPitch * 0.84;
      setTiltedPose(transformManager, previous.position, gunEntity, palm[0], palm[1], palm[2], barrelYaw, -barrelPitch);
      if (shotVisible) {
        const forward = Math.cos(barrelPitch) * .62 - Math.sin(barrelPitch) * .085;
        const muzzleX = palm[0] + Math.sin(barrelYaw) * forward;
        const muzzleY = palm[1] + Math.sin(barrelPitch) * .62 + Math.cos(barrelPitch) * .085;
        const muzzleZ = palm[2] + Math.cos(barrelYaw) * forward;
        if (flashVisible) setTiltedPose(transformManager, previous.position, flashEntity, muzzleX, muzzleY, muzzleZ, barrelYaw, -barrelPitch);
        const dx = previous.shotEndX - muzzleX, dy = previous.shotEndY - muzzleY, dz = previous.shotEndZ - muzzleZ;
        const distance = Math.hypot(dx, dy, dz);
        if (distance > .2 && dx * Math.sin(barrelYaw) + dz * Math.cos(barrelYaw) > 0) {
          const head = Math.min(1, 1.15 - previous.pulseTime / SHOT_EFFECT_SECONDS);
          const tail = Math.max(0, head - Math.min(.55, 4 / distance));
          transformManager.setEntityScale(traceEntity, [.22, .22, distance * (head - tail)], false);
          transformManager.setEntityRotation(traceEntity, -Math.atan2(dy, Math.hypot(dx, dz)), AXLE, true);
          transformManager.setEntityRotation(traceEntity, Math.atan2(dx, dz), VERTICAL, true);
          transformManager.setEntityPosition(traceEntity, [muzzleX + dx * tail, muzzleY + dy * tail, muzzleZ + dz * tail], true);
          tracerVisible = true;
        }
      }
    }
    if (!tracerVisible && previous.effectVisible) transformManager.setEntityPosition(traceEntity, [0, -120, 0], false);
    previous.effectVisible = tracerVisible;
    if (!flashVisible && previous.flashVisible) transformManager.setEntityPosition(flashEntity, [0, -120, 0], false);
    previous.flashVisible = flashVisible;
    const animalTick = Math.floor(previous.time * 12);
    for (let index = 0; index < animals.length; index += 1) {
      const animal = animals[index];
      if (!animal) continue;
      const route = ANIMAL_ROUTES[index];
      const near = !indoors && Math.hypot(route.x - focusX, route.z - focusZ) < 28;
      if (!near) {
        if (previous.animalsVisible[index]) scene.removeAssetEntities(animal.asset);
      } else if (!previous.animalsVisible[index] || previous.animalTick !== animalTick) {
        const pose = animalPose(route, previous.time);
        setPose(transformManager, previous.position, animal.rootEntity, pose.x, groundHeight(pose.x, pose.z) + pose.lift, pose.z, pose.yaw);
        if (animal.walk && animal.walk.duration > 0) {
          animal.walk.animator.applyAnimation(animal.walk.clip, previous.time % animal.walk.duration);
          animal.walk.animator.updateBoneMatrices();
        }
        if (!previous.animalsVisible[index]) scene.addAssetEntities(animal.asset);
      }
      previous.animalsVisible[index] = near;
    }
    previous.animalTick = animalTick;
    const peopleRate = 15;
    previous.peopleTime += dt;
    const peopleTickDue = previous.firstFrame || previous.peopleTime >= 1 / peopleRate;
    if (peopleTickDue) {
      previous.peopleTime %= 1 / peopleRate;
      previous.peopleTick += 1;
    }
    const staggerPeople = lowerDetail && animationTick !== lastAnimationTick;
    if (peopleTickDue || staggerPeople) {
      indexPositions(previous.trafficGrid, traffic);
      let counterSlots = 2;
      const onFoot = world.walking && !world.swimming && !indoors;
      const personalObstacle = world.altitude < 1 ? {x: world.carX, z: world.carZ, yaw: world.carYaw, length: world.roadLength} : null;
      for (let index = 0; index < people.length; index += 1) {
        const pose = people[index];
        const range = Math.max(Math.abs(pose.x - focusX), Math.abs(pose.z - focusZ));
        // Keep nearby pedestrians and the crossing responsive. Spread the
        // outer crowd's movement and collision queries across simulation ticks.
        const stride = range > 62 && !previous.peopleVisible[index] ? backgroundStride :
          lowerDetail && range > 24 && index !== CROSSING_PEDESTRIAN ? 2 : 1;
        const keepTogether = !lowerDetail || index === CROSSING_PEDESTRIAN || onFoot && range <= 14;
        if (keepTogether) {
          if (!peopleTickDue || previous.peopleTick % stride !== index % stride) continue;
        } else {
          const interval = 3 * stride;
          if (!staggerPeople || Math.floor((animationTick - index) / interval) ===
            Math.floor((lastAnimationTick - index) / interval)) continue;
        }
        const mayCounter = onFoot && world.lift < 0.38 && counterSlots > 0;
        const elapsed = Math.min(0.5, previous.time - previous.peopleUpdatedAt[index]);
        previous.peopleUpdatedAt[index] = previous.time;
        const hitPlayer = updatePerson(pose, index, elapsed, focusX, focusZ, onFoot, previous.time, mayCounter, traffic, personalObstacle,
          previous.trafficGrid, previous.vehicleRange);
        if (pose.windup > 0) counterSlots -= 1;
        if (hitPlayer && previous.hurtTime === 0) {
          previous.health = Math.max(0, previous.health - 14);
          previous.hurtTime = 0.55;
          previous.meleeImpactIn = 0;
          previous.punchTime = 0;
          previous.healDelay = 6;
          previous.streetSound = 'punch';
          previous.streetSoundId += 1;
        }
      }
    }
    if (dt > 0) previous.crowdFrameTime += (dt - previous.crowdFrameTime) * Math.min(1, dt * 2);
    if (peopleTickDue) {
      if (previous.peopleTick % 2 === 1) {
        const frameTime = previous.crowdFrameTime;
        let limit = lowerDetail ? 14 : VISIBLE_CROWD_LIMIT;
        if (lowerDetail && (frameTime > 1 / 43 || previous.crowdLimit <= 11 && frameTime > 1 / 50)) limit = 11;
        if (lowerDetail && (frameTime > 1 / 29 || previous.crowdLimit === 9 && frameTime > 1 / 36)) limit = 9;
        previous.crowdLimit = limit;
        selectCrowd(people, focusX, focusZ, lowerDetail ? 32 : 38, CROWD_COPIES, previous.peopleVisible,
          previous.peopleSlots, previous.crowdCandidates, previous.crowdDistances, CROWD_MODEL_COUNT,
          limit, previous.cameraEye, previous.cameraTarget);
      }
      let transformsChanged = false;
      try {
        for (let slot = 0; slot < characterSet.people.length; slot += 1) {
          const index = previous.peopleSlots[slot];
          const person = characterSet.people[slot];
          const transform = previous.peopleTransforms[slot];
          if (index < 0) {
            if (previous.crowdAttached[slot]) {
              scene.removeEntities(person.entities);
              previous.crowdAttached[slot] = false;
            }
            previous.peopleSlots[slot] = -1;
            transform.index = -1;
            continue;
          }
          if (!previous.crowdAttached[slot]) {
            scene.addEntities(person.entities);
            previous.crowdAttached[slot] = true;
          }
          const pose = people[index];
          const stable = pose.impact.time <= 0 && pose.health > 0 && pose.recoil <= 0;
          if (stable && transform.index === index && transform.x === pose.x && transform.z === pose.z &&
            transform.yaw === pose.yaw) continue;
          if (!transformsChanged) transformManager.openLocalTransformTransaction();
          transformsChanged = true;
          transform.index = stable ? index : -1;
          transform.x = pose.x;
          transform.z = pose.z;
          transform.yaw = pose.yaw;
          const floor = groundHeight(pose.x, pose.z);
          previous.peopleRenderY[slot] = floor + 1 + pose.impact.lift;
          if (pose.child) {
            transformManager.setEntityScale(person.entity, [0.68, 0.68, 0.68], false);
            transformManager.setEntityRotation(person.entity, pose.yaw, VERTICAL, true);
            previous.position[0] = pose.x;
            previous.position[1] = floor;
            previous.position[2] = pose.z;
            transformManager.setEntityPosition(person.entity, previous.position, true);
            continue;
          }
          if (pose.impact.time > 0) {
            const turn = Math.min(1, (1.25 - pose.impact.time) * 2.8);
            setTiltedPose(transformManager, previous.position, person.entity, pose.x, floor + pose.impact.lift + turn * 0.14,
              pose.z, pose.yaw, -turn * 1.56, Math.sin(pose.impact.time * 6) * 0.54 * turn);
            continue;
          }
          if (pose.health <= 0) {
            const fall = Math.min(1, (KNOCKDOWN_SECONDS - pose.down) / 0.24);
            setTiltedPose(transformManager, previous.position, person.entity, pose.x, floor + 0.14 * fall, pose.z, pose.yaw,
              -fall * 1.48, fall * 0.22);
            continue;
          }
          if (pose.recoil > 0) setTiltedPose(transformManager, previous.position, person.entity, pose.x, floor, pose.z, pose.yaw, -pose.recoil * 0.22);
          else setPose(transformManager, previous.position, person.entity, pose.x, floor, pose.z, pose.yaw);
        }
      } finally {
        if (transformsChanged) transformManager.commitLocalTransformTransaction();
      }
    }

    const freeLook = world.walking;
    previous.targetLens += ((world.boosting ? 32 : 28) - previous.targetLens) * (1 - Math.exp(-5 * dt));
    if (Math.abs(previous.targetLens - previous.lens) > 0.15) {
      previous.lens = previous.targetLens;
      camera.setLensProjection(previous.lens, aspect, 0.36, 620);
    }
    const followYaw = freeLook ? world.walkingYaw + orbitAngle : carYaw;
    const lockStarted = !freeLook && !previous.cameraLocked;
    previous.cameraLocked = !freeLook;
    previous.cameraYaw = lockStarted || previous.firstFrame ? followYaw :
      interpolateAngle(previous.cameraYaw, followYaw, 1 - Math.exp(-8 * dt));
    const targetPitch = freeLook ? indoors ? Math.max(-0.47, Math.min(0.50, pitch.value)) : pitch.value : 0;
    previous.cameraPitch = lockStarted ? 0 : previous.cameraPitch + (targetPitch - previous.cameraPitch) * (1 - Math.exp(-12 * dt));
    const backX = -Math.sin(previous.cameraYaw);
    const backZ = -Math.cos(previous.cameraYaw);
    const grounded = world.swimming ? city.water.surface : world.walking ? heroFloor : carFloor;
    const armed = drawnWeapon !== 'fists';
    const radius = world.walking ? (indoors ? 3.35 : flying ? 6.6 : armed ? 4.05 : 5.2) + sprintBlend * 0.55 :
      plane ? (world.vehicle === 'passengerJet' ? 29 : 14) : 7.2 + Math.min(2.4, Math.abs(world.speed) * 0.041);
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
    const blend = previous.firstFrame || restarting || lockStarted || clearance < 1 ? 1 : 1 - Math.exp(-10 * dt);
    const shoulder = armed ? 0.53 * clearance : 0;
    const cameraX = focusX + backX * distance * clearance + backZ * shoulder;
    const unclampedCameraY = aimHeight + height * clearance;
    const cameraY = districtInterior ? Math.min((world.mallLevel + 1) * districtMall.floorHeight - 0.4, unclampedCameraY) :
      insideMall ? Math.min(6.38, unclampedCameraY) : unclampedCameraY;
    const cameraZ = focusZ + backZ * distance * clearance - backX * shoulder;
    previous.cameraX += (cameraX - previous.cameraX) * blend;
    previous.cameraY += (cameraY - previous.cameraY) * blend;
    previous.cameraZ += (cameraZ - previous.cameraZ) * blend;
    const lookAhead = armed ? weaponInfo.gun.range : Math.min(0.8, distance * 0.12);
    const lookUp = armed ? .05 + Math.tan(Math.max(-.75, Math.min(.75, previous.cameraPitch * .84))) * lookAhead :
      Math.max(0, previous.cameraPitch - 0.50) * 3.6;
    previous.cameraEye[0] = previous.cameraX;
    previous.cameraEye[1] = previous.cameraY + (armed ? previous.aimKick * .43 : 0);
    previous.cameraEye[2] = previous.cameraZ;
    previous.cameraTarget[0] = focusX - backX * lookAhead;
    previous.cameraTarget[1] = aimHeight + lookUp;
    previous.cameraTarget[2] = focusZ - backZ * lookAhead;
    camera.lookAt(previous.cameraEye, previous.cameraTarget, VERTICAL);
    const lightCycle = cityLightCycle(previous.time);
    const nightAmount = lightCycle.phase === 2 ? 1 - lightCycle.blend : lightCycle.nextPhase === 2 ? lightCycle.blend : 0;
    const nightSky = nightAmount > 0.5;
    const skyReady = skyAsset?.isValid && skyDome && skyDay && skyNight;
    const skyLoaded = skyReady && previous.nightSky === undefined;
    const nearDistrict = focusX < -280 || districtInterior;
    if (districtAsset && nearDistrict !== previous.districtAttached) {
      const entities = districtAsset.getEntities();
      if (entities.length > 0) {
        if (nearDistrict) scene.addEntities(entities);
        else scene.removeEntities(entities);
      }
      previous.districtAttached = nearDistrict;
    }
    const nearAirportPlanes = nearDistrict || isPlane(world.vehicle);
    if (passengerAsset && taildraggerAsset && privateJetAsset && nearAirportPlanes !== previous.airportPlanesAttached) {
      for (const asset of [passengerAsset, taildraggerAsset, privateJetAsset]) {
        const entities = asset.getEntities();
        if (entities.length > 0) {
          if (nearAirportPlanes) scene.addEntities(entities);
          else scene.removeEntities(entities);
        }
      }
      previous.airportPlanesAttached = nearAirportPlanes;
    }
    const updateEscalators = !!(escalatorBelts && (districtInterior ||
      (Math.abs(focusX - districtMall.escalators.upX) < 35 && Math.abs(focusZ - 53) < 40)));
    if (skyReady || updateEscalators) {
      transformManager.openLocalTransformTransaction();
      try {
        if (skyReady) {
          if (nightSky !== previous.nightSky) {
            previous.position[0] = 0;
            previous.position[1] = -1500;
            previous.position[2] = 0;
            transformManager.setEntityPosition(nightSky ? skyDay : skyNight, previous.position, false);
            previous.nightSky = nightSky;
          }
          transformManager.setEntityPosition(nightSky ? skyNight : skyDay, previous.cameraEye, false);
          transformManager.setEntityPosition(skyDome, previous.cameraEye, false);
        }
        if (updateEscalators) {
          const run = (districtMall.escalators.south - districtMall.escalators.north) / 30;
          const rise = districtMall.floorHeight / 30;
          const fraction = (previous.time * 3.65 / run) % 1;
          for (const belt of escalatorBelts) {
            previous.position[0] = 0;
            if (belt.up) {
              previous.position[1] = fraction * rise;
              previous.position[2] = fraction * run;
              transformManager.setEntityPosition(belt.up, previous.position, false);
            }
            if (belt.down) {
              previous.position[1] = (1 - fraction) * rise;
              previous.position[2] = (1 - fraction) * run;
              transformManager.setEntityPosition(belt.down, previous.position, false);
            }
          }
        }
      } finally {
        transformManager.commitLocalTransformTransaction();
      }
    }
    if (skyLoaded || lightCycle.phase !== previous.lightingPhase || Math.abs(lightCycle.blend - previous.lightingBlend) >= 0.004) {
      const {phase, nextPhase, blend: mix} = lightCycle;
      const fromLight = CITY_LIGHTS[phase], toLight = CITY_LIGHTS[nextPhase];
      if (skyAsset?.isValid && skyDome && skyDay && skyNight) {
        // Resolve materials from the live model because a cached material can outlive its asset.
        const dome = renderableManager.getMaterialInstanceAt(skyDome, 0);
        dome.setFloat4Parameter('baseColorFactor', [
          fromLight.sky[0] + (toLight.sky[0] - fromLight.sky[0]) * mix,
          fromLight.sky[1] + (toLight.sky[1] - fromLight.sky[1]) * mix,
          fromLight.sky[2] + (toLight.sky[2] - fromLight.sky[2]) * mix, 1,
        ]);
        const overlay = renderableManager.getMaterialInstanceAt(nightSky ? skyNight : skyDay, 0);
        overlay.setFloat4Parameter('baseColorFactor', [1, 1, 1, Math.abs(1 - 2 * nightAmount)]);
      }
      lightManager.setIntensity(sun, fromLight.intensity + (toLight.intensity - fromLight.intensity) * mix);
      lightManager.setColor(sun, [
        fromLight.tint[0] + (toLight.tint[0] - fromLight.tint[0]) * mix,
        fromLight.tint[1] + (toLight.tint[1] - fromLight.tint[1]) * mix,
        fromLight.tint[2] + (toLight.tint[2] - fromLight.tint[2]) * mix,
      ]);
      previous.lightingPhase = phase;
      previous.lightingBlend = mix;
    }

    // Reserve time for close interactions. Rotate the background budget so a
    // pedestrian skipped on a slow frame can catch up on the next one.
    const crowdSlots = characterSet.people.length;
    const animationStart = previous.crowdAnimationCursor;
    let animationBudget = lowerDetail ? previous.crowdLimit <= 9 ? 2 : 3 : 4;
    for (let offset = 0; offset < crowdSlots; offset += 1) {
      const slot = (animationStart + offset) % crowdSlots;
      const index = previous.peopleSlots[slot];
      if (index < 0) {
        previous.peopleAnimated[slot] = -1;
        continue;
      }
      const person = characterSet.people[slot];
      const pose = people[index];
      // Use this frame's camera so turning around immediately refreshes frozen bones.
      const inView = animationInView(pose.x, previous.peopleRenderY[slot],
        pose.z, previous.cameraEye, previous.cameraTarget);
      const dx = pose.x - focusX, dz = pose.z - focusZ;
      const distanceSquared = dx * dx + dz * dz;
      const fightingNearby = distanceSquared < 144 && (pose.defend > 0 || pose.windup > 0 || pose.recoil > 0);
      const interval = lowerDetail && distanceSquared > 16 ** 2 ? 0.1 : distanceSquared > 28 ** 2 ? 1 / 15 : 0.05;
      const immediate = fightingNearby || previous.peopleAnimated[slot] !== index;
      previous.peopleAnimated[slot] = inView ? index : -1;
      if (!inView) continue;
      if (!immediate) {
        if (previous.time - previous.peopleAnimationTime[slot] < interval) continue;
        if (distanceSquared > 6 ** 2) {
          if (animationBudget <= 0) continue;
          animationBudget -= 1;
          previous.crowdAnimationCursor = (slot + 1) % crowdSlots;
        }
      }
      // Spread regular bone updates after a batch of actors enters the view.
      previous.peopleAnimationTime[slot] = previous.time - (immediate ? interval * ((slot % 5) / 5) : 0);
      const talking = !pose.moving && !pose.defend && !pose.recoil && pose.speaker && person.talk >= 0;
      const strike = pose.leftPunch ? person.jab : person.cross;
      const clip = talking ? person.talk : !pose.moving ? pose.defend > 0 && person.guard >= 0 ? person.guard : person.idle : pose.running ? person.run : person.walk;
      if ((pose.impact.time > 0 || pose.health <= 0) && person.down >= 0) {
        animate(person, person.down, pose.impact.time > 0 ? Math.min(0.54, (1.25 - pose.impact.time) * 1.6) :
          Math.min(0.54, KNOCKDOWN_SECONDS - pose.down));
      } else if (pose.recoil > 0 && person.recoil >= 0) {
        animate(person, person.recoil, Math.min(0.319, 0.32 - pose.recoil + previous.time - previous.peopleUpdatedAt[index]));
      } else if (pose.windup > 0 && (strike >= 0 || person.punch >= 0)) {
        animate(person, strike >= 0 ? strike : person.punch,
          Math.min(0.999, 1 - Math.max(0, pose.windup - (previous.time - previous.peopleUpdatedAt[index])) / COUNTER_LENGTH) *
          (strike >= 0 ? COUNTER_LENGTH : person.punchDuration));
      } else animate(person, clip, pose.health <= 0 ? 0.3 : previous.time * (pose.running ? 0.95 : pose.moving ? 0.78 : 1) + 0.27 * index, pose.moving && pose.defend > 0 ? person.guardUpper : -1);
    }

    previous.hudTime += dt;
    const canInteract = !world.walking || previous.door !== -1;
    const nearbyTraffic = previous.door >= 0 ? traffic[previous.door] : null;
    const drivenCar = world.trafficSeat >= 0 ? traffic[world.trafficSeat] : null;
    const parkedVehicle = previous.door === -3 ? world.trafficReturn : null;
    const vehicleLabel = nearbyTraffic?.name ?? (drivenCar && previous.door !== -3 ? drivenCar.name :
      VEHICLES[parkedVehicle?.vehicle ?? world.vehicle].name);
    const bikePickup = world.walking && canInteract && isBike(nearbyTraffic?.vehicle ?? parkedVehicle?.vehicle ?? world.vehicle)
      ? nearbyTraffic?.state === 'moving' ? 'take' : 'ride' : null;
    const availableHarborAction = harborAction(world);
    if (previous.firstFrame || previous.hudTime >= 0.18 || switching || restarting || dispatching || publicVehicleReleased || world.checkpoint !== lastCheckpoint || world.mission !== lastMission
      || wasHurt !== (previous.hurtTime > 0)
      || world.walking !== wasWalking || world.exitRequested !== wasExiting
      || hadPace !== (world.heroPace > 0.10) || oldDoor !== previous.door || wasBoosting !== world.boosting
      || wasSwimming !== world.swimming || previous.streetSoundId !== oldSoundId ||
      harborBefore !== world.harborStage || previousHarborAction !== availableHarborAction || wasInsideMall !== insideMall) {
      previous.firstFrame = false;
      previous.hudTime = 0;
      publish({
        walking: world.walking,
        canInteract,
        bikePickup,
        districtMallLevel: districtInterior ? world.mallLevel : null,
        vehicleLabel,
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
        nitroSeconds: Math.ceil(world.boostTicks * SIMULATION_STEP),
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
        missionId: world.missionId,
        jobSerial: previous.serial,
        objectiveAction: Boolean(objective && objective.kind === 'interact' && canAdvanceJob(world)),
        nearbyMission: previous.nearbyMission,
        vehicle: world.vehicle,
        altitude: world.walking ? !world.swimming && world.verticalSpeed === 0 ? world.lift : 0 : world.altitude,
        dispatchSerial: previous.dispatchSerial,
        dispatchSucceeded: previous.dispatchSucceeded,
        carYaw: world.carYaw,
        personalVehicle: !world.loanerReturn && world.trafficSeat < 0,
        personalParking: world.trafficReturn ? {x: world.trafficReturn.x, z: world.trafficReturn.z} : null,
        bikeCharge: world.bikeCharge,
        bikeSteering: world.steering,
        health: Math.ceil(previous.health),
        hurt: previous.hurtTime > 0,
        recovered: previous.recovered,
        roadRecoveries: world.roadRecoveries,
        activity: galleriaActivity(world),
        harborStage: world.harborStage,
        harborAction: availableHarborAction,
        insideMall,
        upperFloor,
      });
    }
    if (measure) {
      previous.frameSamples[previous.frameSampleCount++] = timeSinceLastFrame * 1000;
      previous.frameCpuTotal += performance.now() - cpuStart;
      if (previous.frameSampleCount === previous.frameSamples.length) {
        const samples = previous.frameSamples;
        samples.sort((a, b) => a - b);
        let time = 0, overBudget = 0;
        for (const sample of samples) {
          time += sample;
          if (sample > 17.5) overBudget += 1;
        }
        publishStats({fps: 1000 * samples.length / time,
          p95: samples[Math.ceil(0.95 * samples.length) - 1],
          p99: samples[Math.ceil(0.99 * samples.length) - 1],
          cpu: previous.frameCpuTotal / samples.length, overBudget});
        previous.frameSampleCount = 0;
        previous.frameCpuTotal = 0;
      }
    }
  }, [animals, bikeParts, canRender, districtAsset, passengerAsset, taildraggerAsset, privateJetAsset, distantTraffic, escalatorBelts, signalLamps, skyAsset, skyDay, skyNight, skyDome, renderableManager, renderer, lightManager, sun, capeAsset, capeEntity, scene, characterSet, vehicleEntities, fleetRigs, flames, markerEntity, trafficEntities, trafficRiders, helicopterParts, traceEntity, flashEntity, ringEntity, rippleEntity, gunEntity, wheels,
    props.initialLocation, props.allowSavedVehicle, sceneId, view, camera, paused, streetAction, equippedWeapon, harborInteraction, performanceMode, resetFrame, clearSurface,
    jobCommand, vehicleCommand, availableJobs, interaction, stick, orbit, pitch, autoRun, throttle, brake, steerLeft, steerRight,
    climb, nitroRequest, descend, trigger, engineLevel, transformManager, publish, publishReady, publishStats, frameStatsEnabled]);

  return (
    <>
      <CrowdModels onAsset={registerCrowd} />
      <Skybox colorInHex="#000000" />
      <EnvironmentalLight source={IBL_SOURCE} intensity={16_000} />
      {renderingEnabled && canRender && <FilamentView style={styles.view} enableTransparentRendering={false} renderCallback={renderFrame} />}
    </>
  );
}

export default function CityScene(props: SceneProps) {
  useCityPerformance(props.renderingEnabled);
  const isAndroid = Platform.OS === 'android';
  const affectedDevice = Platform.OS === 'android' && Platform.constants.Model === 'RMX3782';
  const performanceMode = props.performanceMode || affectedDevice;
  // Allow dynamic resolution on Android too so GPU-heavy frames can scale slightly to hold 60 FPS.
  const resolution = props.performanceMode ? PERFORMANCE_RESOLUTION : BALANCED_RESOLUTION;
  return (
    <FilamentScene backend={affectedDevice ? 'vulkan' : undefined} shadowing={false}
      postProcessing={!isAndroid || !props.performanceMode} screenSpaceRefraction={false} dynamicResolutionOptions={resolution}
      antiAliasing={props.performanceMode ? 'none' : 'FXAA'}>
      <SceneContent {...props} performanceMode={performanceMode} />
    </FilamentScene>
  );
}

const styles = StyleSheet.create({
  view: {flex: 1},
});
