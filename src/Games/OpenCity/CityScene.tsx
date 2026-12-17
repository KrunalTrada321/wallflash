import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Platform, StyleSheet} from 'react-native';
import {
  EnvironmentalLight,
  FilamentScene,
  FilamentView,
  Light,
  Skybox,
  useFilamentContext,
  useModel,
  useSyncSharedValue,
  useWorkletEffect,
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
import highlands from './highlands.json';
import {BIKE_IDS, bikeTelemetry, isBike, type BikeId} from './bikes';
import {OUTFITS, type OutfitId} from './outfits';
import supercars from './supercars.json';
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
import {frameDelta, selectCrowd} from './runtime';
import {
  attackPeople, COUNTER_LENGTH, createPeople, createTraffic, KNOCKDOWN_SECONDS, PUBLIC_BIKES, PUBLIC_HELICOPTER_INDEX, TRAFFIC_COUNT, TRAFFIC_ENTITY_COUNT,
  updatePerson, updateTraffic, weaponInfo, type StreetAction, type Weapon,
} from './streetLife';

const CITY_MODEL = {uri: 'open-city/city_block.glb'};
const EXPANSION_MODEL: number = require('../../assets/game/open-city/scene/city_expansion.glb');
const FLIGHT_CAPE_MODEL: number = require('../../assets/game/open-city/scene/flight_cape.glb');
const COURIER_MODEL: number = require('../../assets/game/open-city/scene/pedestrian-npc-01.glb');
const HERO_MODEL: number = require('../../assets/game/open-city/scene/player-npc-04.glb');
const RUNNER_MODEL: number = require('../../assets/game/open-city/scene/pedestrian-npc-07.glb');
const CAR_MODEL = {uri: 'open-city/car.glb'};
const CHECKPOINT_MODEL = {uri: 'open-city/checkpoint.glb'};
const FLEET_MODEL = {uri: 'open-city/supercar_fleet.glb'};
const BOOST_FLAME_MODEL = {uri: 'open-city/nitro_flame.glb'};
const FLEET_EXHAUST = {
  touring: supercars[2],
  apex: supercars[1],
};
const OTHER_EXHAUST = {
  ferrari: {exhausts: [-0.165, 0, 0.165], exhaustY: 0.33, length: 4.52},
  scooter: {exhausts: [0.24], exhaustY: 0.31, length: 2.00},
  pickup: {exhausts: [0.66], exhaustY: 0.33, length: 4.72},
};
const GUN_MODEL = {uri: 'open-city/service_rifle.glb'};
const TRACE_MODEL = {uri: 'open-city/shot_trace.glb'};
const FLASH_MODEL = {uri: 'open-city/shot_flash.glb'};
const RING_MODEL = {uri: 'open-city/mission_ring.glb'};
const SCOOTER_MODEL = {uri: 'open-city/dispatch_scooter.glb'};
const PICKUP_MODEL = {uri: 'open-city/dispatch_pickup.glb'};
const BOAT_MODEL = {uri: 'open-city/dispatch_boat.glb'};
const HELICOPTER_MODEL = {uri: 'open-city/dispatch_helicopter.glb'};
const ROTOR_MODEL = {uri: 'open-city/helicopter_rotor.glb'};
const RIPPLE_MODEL = {uri: 'open-city/ripple.glb'};
const VERTICAL: [number, number, number] = [0, 1, 0];
const AXLE: Float3 = [1, 0, 0];
const PEDESTRIANS_PER_MODEL = 12;
const PEDESTRIAN_INSTANCES = {instanceCount: PEDESTRIANS_PER_MODEL, shouldReleaseSourceData: false};
const BOOST_FLAME_INSTANCES = {instanceCount: 3};
const HELICOPTER_INSTANCES = {instanceCount: 2};
const IBL_SOURCE = {uri: 'RNF_default_env_ibl.ktx'};
const CITY_LIGHTING = [
  {sky: '#a7c4d7', ambient: 20_000, intensity: 40_000, kelvin: 4200, direction: [-0.8, -0.35, -0.45]},
  {sky: '#82b7d6', ambient: 24_000, intensity: 58_000, kelvin: 5400, direction: [-0.55, -0.70, -0.45]},
  {sky: '#000000', ambient: 15_000, intensity: 9_000, kelvin: 8500, direction: [0.45, -0.80, 0.40]},
] satisfies {sky: string; ambient: number; intensity: number; kelvin: number; direction: Float3}[];
const SCENE_RESOLUTION: DynamicResolutionOptions = {enabled: true, homogeneousScaling: true, minScale: [0.66, 0.66]};
const PERFORMANCE_RESOLUTION: DynamicResolutionOptions = {
  enabled: true, homogeneousScaling: true, minScale: [0.52, 0.52], maxScale: [0.82, 0.82],
};
const FRAME_RATE_OPTIONS = {headRoomRatio: 0.15, scaleRate: 1 / 8};
const REALME_FRAME_RATE_OPTIONS = {headRoomRatio: 0.25, scaleRate: 1 / 4};
const REALME_RESOLUTION: DynamicResolutionOptions = {
  ...PERFORMANCE_RESOLUTION, minScale: [0.46, 0.46], maxScale: [0.64, 0.64],
};
const REALME_REDUCED_RESOLUTION: DynamicResolutionOptions = {
  ...REALME_RESOLUTION, maxScale: [0.54, 0.54],
};
let nextSceneId = 0;
export const CITY_ASSET_COUNT = 20;
export type StreetSound = 'swing' | 'punch' | 'gun' | 'splash';
export type JobCommand = {serial: number; id: MissionId | null; attempt: number; checkpoint: number; remaining: number;
  resume?: boolean; harborStage?: HarborStage};
export type VehicleCommand = {serial: number; vehicle: VehicleId; pad: number};

export type GameHud = {
  walking: boolean;
  canInteract: boolean;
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
  vehicleCommand: ISharedValue<VehicleCommand>;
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
  walkDuration: number; runDuration: number; jump: number; jumpDuration: number; punch: number; punchDuration: number;
  jab: number; cross: number; guard: number; down: number; fly: number;
  talk: number; aim: number; fire: number; fireDuration: number};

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
  let jab = -1, cross = -1, guard = -1, down = -1, fly = -1;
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
    if (name.endsWith('_BoxJab')) jab = i;
    if (name.endsWith('_BoxCross')) cross = i;
    if (name.endsWith('_BoxGuard')) guard = i;
    if (name.endsWith('_Down')) down = i;
    if (name.endsWith('_Fly')) fly = i;
  }
  return {entity: instance.getRoot(), animator, idle, walk, run, jump: jumpClip, punch, talk, aim, fire,
    jab, cross, guard, down, fly,
    fireDuration: fire >= 0 ? animator.getAnimationDuration(fire) : 0,
    jumpDuration: jumpClip >= 0 ? animator.getAnimationDuration(jumpClip) : 0,
    punchDuration: punch >= 0 ? animator.getAnimationDuration(punch) : 0,
    walkDuration: animator.getAnimationDuration(walk), runDuration: animator.getAnimationDuration(run)};
}

function animate(actorData: Actor, clip: number, time: number) {
  'worklet';
  actorData.animator.applyAnimation(clip, time);
  actorData.animator.updateBoneMatrices();
}

function createDrawState(world: World) {
  'worklet';
  return {
    frameTime: 0,
    hudTime: 0.1,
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
    cameraYaw: world.walkingYaw,
    cameraLocked: false,
    cameraPitch: 0,
    cameraX: world.heroX - Math.sin(world.walkingYaw) * 6,
    cameraY: 4,
    cameraZ: world.heroZ - Math.cos(world.walkingYaw) * 6,
    time: 0,
    peopleTime: 0.04,
    slowFrames: 0,
    smoothFrames: 0,
    reduceDetail: false,
    peopleTick: 0,
    peopleVisible: Array<boolean>(PEDESTRIAN_COUNT).fill(false),
    peopleSlots: Array<number>(PEDESTRIANS_PER_MODEL * 2).fill(-2),
    crowdCandidates: Array<number>(PEDESTRIANS_PER_MODEL * 2).fill(-1),
    crowdDistances: Array<number>(PEDESTRIANS_PER_MODEL * 2).fill(Infinity),
    peopleUpdatedAt: Array<number>(PEDESTRIAN_COUNT).fill(0),
    trafficVisible: Array<boolean>(TRAFFIC_ENTITY_COUNT).fill(true),
    trafficRenderX: Array<number>(TRAFFIC_ENTITY_COUNT).fill(NaN),
    trafficRenderZ: Array<number>(TRAFFIC_ENTITY_COUNT).fill(NaN),
    trafficRenderYaw: Array<number>(TRAFFIC_ENTITY_COUNT).fill(NaN),
    trainerAltitude: -1,
    trafficTime: 0,
    door: -1,
    parkedBackup: null as World['trafficReturn'],
    handledAction: 0,
    handledTrigger: 0,
    punchTime: 0,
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
    pulseX: 0,
    pulseY: 0,
    pulseZ: 0,
    pulseYaw: 0,
    shotPitch: 0,
    pulseRange: 1,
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

function SceneContent(props: SceneProps & {limitDetail: boolean; onDetailChange: (reduced: boolean) => void}) {
  const [sceneId] = useState(() => nextSceneId++);
  const [dayPhase, setDayPhase] = useState(0);
  useEffect(() => {
    if (!props.renderingEnabled) return;
    const timer = setInterval(() => setDayPhase(phase => (phase + 1) % CITY_LIGHTING.length), 90_000);
    return () => clearInterval(timer);
  }, [props.renderingEnabled]);
  const lighting = CITY_LIGHTING[dayPhase];
  const {camera, view, scene, transformManager, renderableManager, nameComponentManager} = useFilamentContext();
  const cityModel = useModel(CITY_MODEL);
  const expansionModel = useModel(EXPANSION_MODEL);
  const capeModel = useModel(FLIGHT_CAPE_MODEL, {addToScene: false});
  const heroModel = useModel(HERO_MODEL, {shouldReleaseSourceData: false});
  const couriers = useModel(COURIER_MODEL, PEDESTRIAN_INSTANCES);
  const runners = useModel(RUNNER_MODEL, PEDESTRIAN_INSTANCES);
  const bikeModel = useModel({uri: 'open-city/player_bikes_placeholder.glb'});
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
  const boostFlame = useModel(BOOST_FLAME_MODEL, BOOST_FLAME_INSTANCES);
  const gun = useModel(GUN_MODEL);
  const trace = useModel(TRACE_MODEL);
  const flash = useModel(FLASH_MODEL);
  const ring = useModel(RING_MODEL);
  const scooter = useModel(SCOOTER_MODEL);
  const pickup = useModel(PICKUP_MODEL);
  const boat = useModel(BOAT_MODEL);
  const helicopter = useModel(HELICOPTER_MODEL, HELICOPTER_INSTANCES);
  const rotor = useModel(ROTOR_MODEL, HELICOPTER_INSTANCES);
  const rippleModel = useModel(RIPPLE_MODEL);
  const cityAsset = cityModel.state === 'loaded' ? cityModel.asset : undefined;
  const expansionAsset = expansionModel.state === 'loaded' ? expansionModel.asset : undefined;
  const capeAsset = capeModel.state === 'loaded' ? capeModel.asset : undefined;
  const capeEntity = capeModel.state === 'loaded' ? capeModel.rootEntity : undefined;
  const carAsset = car.state === 'loaded' ? car.asset : undefined;
  const courierAsset = couriers.state === 'loaded' ? couriers.asset : undefined;
  const runnerAsset = runners.state === 'loaded' ? runners.asset : undefined;
  const heroAsset = heroModel.state === 'loaded' ? heroModel.asset : undefined;
  const {shirt, pants, accessories} = OUTFITS[props.equippedOutfit ?? 'original'];
  useWorkletEffect(() => {
    'worklet';
    if (!heroAsset) return;
    const body = heroAsset.getFirstEntityByName('BaseHuman');
    if (body) {
      // Keep these primitive slots in sync with the character rigging script.
      renderableManager.getMaterialInstanceAt(body, 1).setFloat4Parameter('baseColorFactor', shirt);
      renderableManager.getMaterialInstanceAt(body, 2).setFloat4Parameter('baseColorFactor', pants);
    }
    for (const name of ['Sunglasses', 'Gold curb chain']) {
      const entity = heroAsset.getFirstEntityByName(name);
      if (entity) {
        if (accessories) scene.addEntity(entity);
        else scene.removeEntity(entity);
      }
    }
  });
  const carEntity = car.state === 'loaded' ? car.rootEntity : undefined;
  const markerEntity = marker.state === 'loaded' ? marker.rootEntity : undefined;
  const traceEntity = trace.state === 'loaded' ? trace.rootEntity : undefined;
  const flashEntity = flash.state === 'loaded' ? flash.rootEntity : undefined;
  const ringEntity = ring.state === 'loaded' ? ring.rootEntity : undefined;
  const rippleEntity = rippleModel.state === 'loaded' ? rippleModel.rootEntity : undefined;
  const gunEntity = gun.state === 'loaded' ? gun.rootEntity : undefined;
  const scooterEntity = scooter.state === 'loaded' ? scooter.rootEntity : undefined;
  const pickupEntity = pickup.state === 'loaded' ? pickup.rootEntity : undefined;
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
    if (!apex || !touring || traffic.some(rig => !rig)) return undefined;
    return {apex, touring, traffic: traffic.filter((rig): rig is NonNullable<typeof rig> => rig !== null)};
  }, [fleetAsset, transformManager]);
  const vehicleEntities = useMemo(() => {
    if (!bikeParts || !carEntity || !fleetRigs || !scooterEntity || !pickupEntity || !boatEntity || !helicopterEntity) return undefined;
    const bikeEntities = Object.fromEntries(bikeParts.map(part => [part.id, part.body!])) as Record<BikeId, Entity>;
    return {...bikeEntities, ferrari: carEntity, touring: fleetRigs.touring.entity,
      pickup: pickupEntity, apex: fleetRigs.apex.entity, boat: boatEntity, helicopter: helicopterEntity};
  }, [bikeParts, boatEntity, carEntity, fleetRigs, helicopterEntity, pickupEntity, scooterEntity]);
  const trafficEntities = useMemo(() => {
    if (!fleetRigs || !helicopterParts || !bikeAsset) return undefined;
    const parkedBikes = PUBLIC_BIKES.map(bike => bikeAsset.getFirstEntityByName('public_' + bike.vehicle));
    if (parkedBikes.some(entity => !entity)) return undefined;
    return [...fleetRigs.traffic.map(rig => rig.entity), helicopterParts.trainer, ...parkedBikes as Entity[]];
  }, [bikeAsset, fleetRigs, helicopterParts]);
  const assetsLoaded = [bikeAsset, cityAsset, expansionAsset, carAsset, courierAsset, runnerAsset, heroAsset, markerEntity,
    fleetAsset, flameAsset, gunEntity, traceEntity, flashEntity, rippleEntity, ringEntity,
    scooterEntity, pickupEntity, boatEntity, helicopterAsset, rotorAsset].filter(Boolean).length;
  const {onAssetsLoaded} = props;
  useEffect(() => onAssetsLoaded(assetsLoaded), [assetsLoaded, onAssetsLoaded]);
  const characterSet = useMemo(() => {
    if (!courierAsset || !runnerAsset || !heroAsset) return undefined;
    const male = courierAsset.getAssetInstances().map(item => actor(item, nameComponentManager));
    const female = runnerAsset.getAssetInstances().map(item => actor(item, nameComponentManager));
    const hero = actor(heroAsset.getAssetInstances()[0], nameComponentManager);
    const people = male.flatMap((item, index) => [item, female[index]]);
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
  const [initialState] = useState(() => {
    const world = createWorld(props.resumeHarborStage, props.initialPickup);
    if (props.initialLocation) restoreLocation(world, props.initialLocation, props.allowSavedVehicle);
    return JSON.stringify({world, people: createPeople(), traffic: createTraffic()} satisfies SimulationState);
  });
  useWorkletEffect(() => {
    'worklet';
    // Parsing here gives the render runtime ordinary JS objects without shared-value proxies.
    const state = JSON.parse(initialState) as SimulationState;
    sceneStates().set(sceneId, {...state, draw: createDrawState(state.world)});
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
    harborInteraction, limitDetail, onHud, onDetailChange, renderingEnabled} = props;
  const publish = useRunOnJS(onHud, [onHud]);
  const reportDetail = useRunOnJS(onDetailChange, [onDetailChange]);
  const resetFrame = useSharedValue(true);
  useEffect(() => {
    resetFrame.value = true;
  }, [renderingEnabled, resetFrame]);

  const renderFrame = useCallback(({timeSinceLastFrame}: FrameInfo) => {
    'worklet';
    if (!cityAsset || !expansionAsset || !characterSet || !vehicleEntities || !fleetRigs || !flames || !markerEntity ||
      !trafficEntities || !helicopterParts || !traceEntity || !flashEntity ||
      !rippleEntity || !gunEntity || !ringEntity) {
      return;
    }
    // The render runtime keeps the simulation alive when the native surface is recreated.
    const localState = sceneStates().get(sceneId);
    if (!localState) return;
    const {draw: previous, world, people, traffic} = localState;
    const aspect = view.getAspectRatio();
    if (!(aspect > 0)) {
      return;
    }
    if (aspect !== previous.aspect) {
      camera.setLensProjection(previous.lens, aspect, 0.36, 620);
      previous.aspect = aspect;
    }
    if (paused.value) {
      previous.frameTime = 0;
      resetFrame.value = true;
      previous.nitroRequest = nitroRequest.value;
      previous.handledAction = streetAction.value.id;
      previous.handledTrigger = trigger.value.id;
      previous.harborInteraction = harborInteraction.value;
      return;
    }

    const dt = frameDelta(timeSinceLastFrame, resetFrame.value);
    if (resetFrame.value || dt === 0) previous.frameTime = 0;
    resetFrame.value = false;
    const wasReduced = previous.reduceDetail;
    // Adapt crowd and traffic detail only after sustained changes, avoiding rapid quality oscillation.
    if (dt > 0.035) {
      previous.slowFrames += dt;
      previous.smoothFrames = 0;
      if (previous.slowFrames > 0.9) previous.reduceDetail = true;
    } else {
      previous.slowFrames = Math.max(0, previous.slowFrames - dt * 0.25);
      if (dt > 0 && dt <= 0.035) previous.smoothFrames += dt;
      else previous.smoothFrames = 0;
      if (previous.smoothFrames > 10) previous.reduceDetail = false;
    }
    if (wasReduced !== previous.reduceDetail) reportDetail(previous.reduceDetail);
    const reducedDetail = limitDetail || previous.reduceDetail;
    const wasHurt = previous.hurtTime > 0;
    previous.hurtTime = Math.max(0, previous.hurtTime - dt);
    previous.healDelay = Math.max(0, previous.healDelay - dt);
    if (previous.healDelay === 0) previous.health = Math.min(200, previous.health + 12 * dt);
    previous.time += dt;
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
    const request = vehicleCommand.value;
    const switching = interaction.value !== previous.interaction;
    const restarting = command.serial !== previous.serial;
    const dispatching = request.serial !== previous.dispatchSerial;
    const trainerDistance = world.trafficSeat === PUBLIC_HELICOPTER_INDEX && world.walking
      ? Math.hypot(world.heroX - world.carX, world.heroZ - world.carZ) : 0;
    const trainerReleased = trainerDistance > 48 ||
      trainerDistance > 18 && Math.hypot(world.heroX - PUBLIC_HELIPAD.x, world.heroZ - PUBLIC_HELIPAD.z) < 11;
    if (trainerReleased) restorePersonalVehicle(world, traffic);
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
        endCampaign(world, command.harborStage);
      }
    } else if (switching) {
      interactWithVehicle(world, traffic);
    }
    if (dispatching) {
      previous.dispatchSerial = request.serial;
      previous.dispatchSucceeded = dispatchVehicle(world, request.vehicle, traffic, request.pad);
    }
    const boostRequest = nitroRequest.value;
    if (boostRequest !== previous.nitroRequest) {
      previous.nitroRequest = boostRequest;
      if (!switching && !restarting && !dispatching) startNitro(world);
    }
    if (restarting || switching || dispatching || trainerReleased) {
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
    const attack = newAction && action.kind === 'attack' && action.weapon === weapon || weapon === 'gun' && wantsFire;
    if (attack && world.walking && !world.swimming && !wasInsideMall && previous.attackCooldown <= 0) {
      const fists = weapon === 'fists';
      const yaw = fists ? world.heroYaw : world.walkingYaw + orbitAngle;
      const shotPitch = fists ? 0 : Math.max(-0.75, Math.min(0.75, previous.cameraPitch * 0.84));
      const strike = attackPeople(people, weapon, world.heroX, world.heroZ, yaw, shotPitch, world.lift);
      world.heroYaw = strike.yaw;
      previous.attackCooldown = weaponInfo[weapon].cooldown;
      previous.punchTime = fists ? 0.38 : 0;
      if (fists) {
        previous.leftPunch = !previous.leftPunch;
        previous.boxingTime = 2.2;
      }
      if (strike.hit) previous.hitTime = 0.24;
      if (strike.downed) previous.knockdownTime = 0.36;
      previous.streetSound = fists ? strike.hit ? 'punch' : 'swing' : 'gun';
      previous.streetSoundId += 1;
      if (!fists) {
        previous.aimKick = weaponInfo.gun.cooldown;
        previous.pulseTime = 0.035;
        previous.pulseX = world.heroX + Math.sin(strike.yaw) * 0.87;
        previous.pulseY = groundHeight(world.heroX, world.heroZ) + world.lift + 1.27;
        previous.pulseZ = world.heroZ + Math.cos(strike.yaw) * 0.87;
        previous.pulseYaw = strike.yaw;
        previous.shotPitch = shotPitch;
        previous.pulseRange = Math.max(0.1, strike.range - 0.87) / Math.cos(shotPitch);
      }
    }
    previous.trafficTime += dt;
    if (previous.trafficTime >= 1 / 20) {
      const parked = world.trafficReturn;
      updateTraffic(traffic, previous.trafficTime, world.walking ? world.heroX : world.carX, world.walking ? world.heroZ : world.carZ,
        parked ? parked.x : world.carX, parked ? parked.z : world.carZ, world.walking, people[CROSSING_PEDESTRIAN], people);
      previous.trafficTime = 0;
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
      stepWorld(world, input.x, input.y, gas, reverse, orbitAngle, level, continuousRun, steeringInput, world.walking ? previous.jumpHoldTime > 0.22 : lifting, traffic, descend.value > 0, people);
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
    const flying = world.walking && !world.swimming && world.lift > 0.45 && previous.jumpHoldTime > 0.22;
    const vehicleMode = VEHICLES[world.vehicle].mode;
    const altitude = previous.altitude + (world.altitude - previous.altitude) * alpha;
    const carFloor = vehicleMode === 'boat' ? city.water.surface + 0.13 + Math.sin(previous.time * 3.4) * 0.05 :
      vehicleMode === 'air' ? Math.max(0.18, groundHeight(carX, carZ)) + altitude : groundHeight(carX, carZ);
    const terrainPitch = vehicleMode === 'road' && carZ >= highlands.north && carFloor > 0
      ? Math.atan2(groundHeight(carX - Math.sin(carYaw) * 1.5, carZ - Math.cos(carYaw) * 1.5) -
        groundHeight(carX + Math.sin(carYaw) * 1.5, carZ + Math.cos(carYaw) * 1.5), 3)
      : 0;
    const focusX = world.walking ? heroX : carX;
    const focusZ = world.walking ? heroZ : carZ;
    const insideMall = world.walking && world.lift < 4 && isInsideGalleria(world.heroX, world.heroZ);
    const drawnWeapon = world.walking && !world.swimming && !insideMall && !flying ? weapon : 'fists';
    const bodyYaw = drawnWeapon === 'gun' ? world.walkingYaw + orbitAngle : heroYaw;
    const roll = !world.walking && isBike(world.vehicle) ? bikeTelemetry(world.vehicle, world.speed, world.steering).lean : !world.walking && vehicleMode === 'road' ? world.steering * Math.min(0.045, Math.abs(world.speed) * 0.002) : 0;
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
          if (id !== world.vehicle) transformManager.setEntityPosition(entity, [0, -120, 0], false);
        }
        previous.vehicleModelsPlaced = true;
        previous.visibleCar = world.vehicle;
        previous.carPlaced = false;
      }
      if (world.walking || previous.renderedWalking) {
        if (world.swimming) {
          setTiltedPose(transformManager, hero.entity, heroX, heroFloor + 0.46 + Math.sin(previous.time * 4) * 0.07,
            heroZ, heroYaw, 0.86);
        } else if (flying) {
          setTiltedPose(transformManager, hero.entity, heroX, heroFloor + 0.28, heroZ, heroYaw, 1.28, previous.heroLean * 0.28);
        } else if (world.walking && sprintBlend > 0) {
          setTiltedPose(transformManager, hero.entity, heroX, heroFloor, heroZ, bodyYaw, sprintBlend * 0.14, previous.heroLean);
        } else {
          setPose(transformManager, hero.entity, heroX, world.walking ? heroFloor : -12, heroZ, bodyYaw);
        }
      }
      previous.renderedWalking = world.walking;
      if (capeAsset && capeEntity) {
        if (flying) {
          transformManager.setTransform(capeEntity, transformManager.getTransform(hero.entity));
          if (!previous.capeVisible) scene.addAssetEntities(capeAsset);
        } else if (previous.capeVisible) {
          scene.removeAssetEntities(capeAsset);
        }
        previous.capeVisible = flying;
      }
      const ridingBike = !world.walking && isBike(world.vehicle) ? world.vehicle : '';
      if (bikeParts) {
        if (previous.visibleBikeRider !== ridingBike) {
          for (const part of bikeParts) if (part.id !== ridingBike) transformManager.setEntityPosition(part.rider!, [0, -120, 0], false);
          if (previous.visibleBikeRider === 'unplaced') transformManager.setEntityPosition(scooterEntity!, [0, -120, 0], false);
          previous.visibleBikeRider = ridingBike;
        }
        const rider = bikeParts.find(part => part.id === ridingBike);
        if (rider) setTiltedPose(transformManager, rider.rider!, carX, carFloor, carZ, carYaw, terrainPitch, roll);
      }
      if (!previous.carPlaced || previous.renderedCarX !== carX || previous.renderedCarZ !== carZ ||
        previous.renderedCarYaw !== carYaw || previous.renderedAltitude !== carFloor || previous.renderedRoll !== roll) {
        const carEntity = world.trafficSeat >= 0 ? trafficEntities[world.trafficSeat] : vehicleEntities[world.vehicle];
        if (roll || terrainPitch) setTiltedPose(transformManager, carEntity, carX, carFloor + 0.022, carZ, carYaw, terrainPitch, roll);
        else setPose(transformManager, carEntity, carX, carFloor + 0.012, carZ, carYaw);
        previous.carPlaced = true;
        previous.renderedCarX = carX;
        previous.renderedCarZ = carZ;
        previous.renderedCarYaw = carYaw;
        previous.renderedAltitude = carFloor;
        previous.renderedRoll = roll;
      }
      const spinning = Math.abs(world.speed) > 0.02;
      const steeringChanged = Math.abs(previous.wheelSteer - world.steering) > 0.002;
      const activeWheels = world.trafficSeat >= 0 ? fleetRigs.traffic[world.trafficSeat]?.wheels :
        world.vehicle === 'apex' ? fleetRigs.apex.wheels : world.vehicle === 'touring' ? fleetRigs.touring.wheels :
          world.vehicle === 'ferrari' ? wheels : undefined;
      if (activeWheels && (spinning || steeringChanged || switching || restarting)) {
        previous.wheelSpin = (previous.wheelSpin + world.speed / 0.35 * dt) % (Math.PI * 2);
        previous.wheelSteer = world.steering;
        for (const wheel of activeWheels) {
          if (wheel.front) setPose(transformManager, wheel.turn, ...wheel.origin, -world.steering * 0.37);
          if (spinning) transformManager.setEntityRotation(wheel.spin, previous.wheelSpin, AXLE, false);
        }
      }
      const ports = !world.walking && world.boosting && vehicleMode === 'road'
        ? world.trafficSeat >= 0 ? supercars[world.trafficSeat] :
          world.vehicle === 'apex' || world.vehicle === 'touring' ? FLEET_EXHAUST[world.vehicle] :
            world.vehicle === 'ferrari' || world.vehicle === 'pickup' || world.vehicle === 'scooter' ? OTHER_EXHAUST[world.vehicle] : undefined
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
      if (switching || restarting || dispatching || trainerReleased) {
        const priorBackup = previous.parkedBackup;
        if (priorBackup && priorBackup.vehicle !== world.vehicle) {
          transformManager.setEntityPosition(vehicleEntities[priorBackup.vehicle], [0, -120, 0], false);
        }
        if (backup) {
          const seatModel = vehicleEntities[world.vehicle];
          if (world.vehicle !== backup.vehicle) transformManager.setEntityPosition(seatModel, [0, -120, 0], false);
          const ground = groundHeight(backup.x, backup.z);
          const height = VEHICLES[backup.vehicle].mode === 'boat' ? city.water.surface + 0.13 :
            backup.vehicle === 'helicopter' ? Math.max(0.18, ground) + (backup.altitude ?? 0) : ground;
          setPose(transformManager, vehicleEntities[backup.vehicle], backup.x, height, backup.z, backup.yaw);
        }
        previous.parkedBackup = backup;
      }
      const flyingHelicopter = vehicleMode === 'air' && !world.walking;
      if (flyingHelicopter) previous.rotorAngle = (previous.rotorAngle + 24 * dt) % (Math.PI * 2);
      if (world.trafficSeat === PUBLIC_HELICOPTER_INDEX) {
        setPose(transformManager, helicopterParts.trainerRotor, carX + Math.sin(carYaw) * 0.11, carFloor + 1.75,
          carZ + Math.cos(carYaw) * 0.11, carYaw + previous.rotorAngle);
      }
      if (vehicleMode === 'air' && world.trafficSeat < 0) {
        previous.mainRotorVisible = true;
        setPose(transformManager, helicopterParts.mainRotor, carX + Math.sin(carYaw) * 0.11, carFloor + 1.75,
          carZ + Math.cos(carYaw) * 0.11, carYaw + previous.rotorAngle);
      } else if (backup?.vehicle === 'helicopter') {
        previous.mainRotorVisible = true;
        const height = Math.max(0.18, groundHeight(backup.x, backup.z)) + (backup.altitude ?? 0);
        setPose(transformManager, helicopterParts.mainRotor, backup.x + Math.sin(backup.yaw) * 0.11, height + 1.75,
          backup.z + Math.cos(backup.yaw) * 0.11, backup.yaw);
      } else if (previous.mainRotorVisible) {
        transformManager.setEntityPosition(helicopterParts.mainRotor, [0, -120, 0], false);
        previous.mainRotorVisible = false;
      }
      const trafficRange = insideMall ? 38 : reducedDetail ? 67 : 120;
      const wheelRange = reducedDetail ? 15 : 30;
      for (let index = 0; index < trafficEntities.length; index += 1) {
        const entity = trafficEntities[index];
        const movingCar = traffic[index];
        if (movingCar.state === 'claimed') {
          previous.trafficRenderX[index] = NaN;
          continue;
        }
        const nearby = Math.abs(movingCar.x - focusX) < trafficRange && Math.abs(movingCar.z - focusZ) < trafficRange;
        if (nearby) {
          const advance = movingCar.speed * previous.trafficTime;
          const x = movingCar.x + Math.sin(movingCar.yaw) * advance;
          const z = movingCar.z + Math.cos(movingCar.yaw) * advance;
          const trainer = index === PUBLIC_HELICOPTER_INDEX;
          const height = movingCar.altitude ?? 0;
          const changed = !previous.trafficVisible[index] || previous.trafficRenderX[index] !== x ||
            previous.trafficRenderZ[index] !== z || previous.trafficRenderYaw[index] !== movingCar.yaw ||
            trainer && previous.trainerAltitude !== height;
          const ground = changed || trainer ? groundHeight(x, z) : 0;
          const floor = trainer ? Math.max(0.18, ground) + height : ground;
          if (changed) {
            setPose(transformManager, entity, x, floor, z, movingCar.yaw);
            previous.trafficRenderX[index] = x;
            previous.trafficRenderZ[index] = z;
            previous.trafficRenderYaw[index] = movingCar.yaw;
            if (trainer) previous.trainerAltitude = height;
          }
          if (index < TRAFFIC_COUNT && movingCar.speed > 0.3 && !insideMall &&
            Math.abs(movingCar.x - focusX) < wheelRange && Math.abs(movingCar.z - focusZ) < wheelRange) {
            const angle = ((movingCar.distance + advance) / 0.35) % (Math.PI * 2);
            for (const wheel of fleetRigs.traffic[index].wheels) {
              transformManager.setEntityRotation(wheel.spin, angle, AXLE, false);
            }
          }
          if (index === PUBLIC_HELICOPTER_INDEX && changed) {
            setPose(transformManager, helicopterParts.trainerRotor, x, floor + 1.75, z + 0.11, movingCar.yaw);
          }
        } else if (previous.trafficVisible[index]) {
          transformManager.setEntityPosition(entity, [0, -12, 0], false);
          if (index === PUBLIC_HELICOPTER_INDEX) transformManager.setEntityPosition(helicopterParts.trainerRotor, [0, -120, 0], false);
        }
        previous.trafficVisible[index] = nearby;
      }
      if (previous.pulseTime > 0) {
        transformManager.setEntityScale(traceEntity, [0.36, 0.36, previous.pulseRange], false);
        transformManager.setEntityRotation(traceEntity, -previous.shotPitch, AXLE, true);
        transformManager.setEntityRotation(traceEntity, previous.pulseYaw, VERTICAL, true);
        transformManager.setEntityPosition(traceEntity, [previous.pulseX,
          previous.pulseY + Math.tan(previous.shotPitch) * 0.48, previous.pulseZ], true);
      } else if (previous.effectVisible) transformManager.setEntityPosition(traceEntity, [0, -12, 0], false);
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
    if (previous.scanIn <= 0 || restarting || switching || dispatching || trainerReleased) {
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

    if (world.walking) {
      const moving = world.heroPace > 0.10;
      const jumping = !flying && !world.swimming && world.lift > 0 && world.verticalSpeed !== 0 && hero.jump >= 0;
      const strikeClip = (previous.leftPunch ? hero.jab : hero.cross) >= 0 ? (previous.leftPunch ? hero.jab : hero.cross) : hero.punch;
      const punching = previous.punchTime > 0 && strikeClip >= 0 && !flying;
      const guarded = equippedWeapon.value === 'fists' && previous.boxingTime > 0 && hero.guard >= 0;
      const clip = flying && hero.fly >= 0 ? hero.fly : jumping ? hero.jump : punching ? strikeClip : world.swimming && moving ? hero.run :
        !moving ? guarded ? hero.guard : hero.idle : sprintBlend > 0 ? hero.run : hero.walk;
      if (clip !== previous.heroClip) {
        previous.previousClip = previous.heroClip;
        previous.previousClipTime = previous.heroClipTime;
        previous.heroClip = clip;
        previous.heroClipTime = 0;
        previous.heroBlend = previous.previousClip < 0 || (clip === hero.run && previous.previousClip === hero.walk) ||
          (clip === hero.walk && previous.previousClip === hero.run) ? 1 : 0;
      }
      if (flying) previous.heroClipTime += dt;
      else if (jumping) previous.heroClipTime = Math.min(hero.jumpDuration * 0.99, (1 - previous.jumpTime) * hero.jumpDuration);
      else if (punching) {
        const duration = strikeClip === hero.punch ? hero.punchDuration : COUNTER_LENGTH;
        previous.heroClipTime = Math.min(duration * 0.99, (1 - previous.punchTime / 0.38) * duration);
      }
      else if (world.swimming) previous.heroClipTime += dt * 0.85;
      else if (moving) previous.heroClipTime = world.gait * 0.5 * (clip === hero.run ? hero.runDuration : hero.walkDuration);
      else previous.heroClipTime += dt;
      hero.animator.applyAnimation(clip, previous.heroClipTime);
      if (previous.heroBlend < 1) {
        previous.heroBlend = Math.min(1, previous.heroBlend + dt / 0.18);
        previous.previousClipTime += dt;
        hero.animator.applyCrossFade(previous.previousClip, previous.previousClipTime, previous.heroBlend);
      } else if (!world.swimming && !punching && !jumping && !flying && sprintBlend > 0 && sprintBlend < 1) {
        hero.animator.applyCrossFade(hero.walk, world.gait * 0.5 * hero.walkDuration, sprintBlend);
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
    if (drawnWeapon !== 'fists') {
      const palm = characterSet.hand ? transformManager.getWorldTransform(characterSet.hand).translation :
        [heroX + Math.cos(heroYaw) * 0.26, heroFloor + 0.93, heroZ - Math.sin(heroYaw) * 0.26];
      const firing = previous.aimKick > 0;
      const barrelYaw = firing ? previous.pulseYaw : bodyYaw;
      const barrelPitch = firing ? previous.shotPitch + Math.sin(previous.aimKick * 26) * 0.08 : previous.cameraPitch * 0.84;
      setTiltedPose(transformManager, gunEntity, palm[0], palm[1], palm[2], barrelYaw, -barrelPitch);
      if (previous.pulseTime > 0) {
        const forward = Math.cos(barrelPitch) * 0.63;
        setTiltedPose(transformManager, flashEntity, palm[0] + Math.sin(barrelYaw) * forward,
          palm[1] + Math.sin(barrelPitch) * 0.63 + 0.085, palm[2] + Math.cos(barrelYaw) * forward, barrelYaw, -barrelPitch);
      }
    }
    const flashVisible = drawnWeapon === 'gun' && previous.pulseTime > 0;
    if (!flashVisible && previous.flashVisible) transformManager.setEntityPosition(flashEntity, [0, -120, 0], false);
    previous.flashVisible = flashVisible;
    const peopleRate = reducedDetail ? 15 : 20;
    previous.peopleTime += dt;
    if (previous.peopleTime >= 1 / peopleRate) {
      previous.peopleTime %= 1 / peopleRate;
      previous.peopleTick = (previous.peopleTick + 1) % 4;
      const peopleRange = reducedDetail ? 39 : 51;
      const poolSize = reducedDetail ? 6 : PEDESTRIANS_PER_MODEL;
      let counterSlots = 2;
      const personalObstacle = world.altitude < 1 ? {x: world.carX, z: world.carZ, yaw: world.carYaw, length: world.roadLength} : null;
      for (let index = 0; index < people.length; index += 1) {
        const pose = people[index];
        const distant = Math.abs(pose.x - focusX) > 62 || Math.abs(pose.z - focusZ) > 62;
        if (distant && !previous.peopleVisible[index] && previous.peopleTick !== index % 4) continue;
        const onFoot = world.walking && !world.swimming && !insideMall;
        const mayCounter = onFoot && world.lift < 0.38 && counterSlots > 0;
        const elapsed = Math.min(0.3, previous.time - previous.peopleUpdatedAt[index]);
        previous.peopleUpdatedAt[index] = previous.time;
        const hitPlayer = updatePerson(pose, index, elapsed, focusX, focusZ, onFoot, previous.time, mayCounter, traffic, personalObstacle);
        if (pose.windup > 0) counterSlots -= 1;
        if (hitPlayer && previous.hurtTime === 0) {
          previous.health = Math.max(0, previous.health - 14);
          previous.hurtTime = 0.55;
          previous.healDelay = 6;
          previous.streetSound = 'punch';
          previous.streetSoundId += 1;
        }
      }
      if (previous.peopleTick % 2 === 1) {
        selectCrowd(people, focusX, focusZ, peopleRange, poolSize, previous.peopleVisible,
          previous.peopleSlots, previous.crowdCandidates, previous.crowdDistances);
      }
      transformManager.openLocalTransformTransaction();
      try {
        for (let slot = 0; slot < characterSet.people.length; slot += 1) {
          const index = previous.peopleSlots[slot];
          const person = characterSet.people[slot];
          if (index < 0) {
            if (index === -2) transformManager.setEntityPosition(person.entity, [0, -120, 0], false);
            previous.peopleSlots[slot] = -1;
            continue;
          }
          const pose = people[index];
          const floor = groundHeight(pose.x, pose.z);
          if (pose.child) {
            transformManager.setEntityScale(person.entity, [0.68, 0.68, 0.68], false);
            transformManager.setEntityRotation(person.entity, pose.yaw, VERTICAL, true);
            transformManager.setEntityPosition(person.entity, [pose.x, floor, pose.z], true);
            continue;
          }
          if (pose.impact.time > 0) {
            const turn = Math.min(1, (1.25 - pose.impact.time) * 2.8);
            setTiltedPose(transformManager, person.entity, pose.x, floor + pose.impact.lift + turn * 0.14,
              pose.z, pose.yaw, -turn * 1.56, Math.sin(pose.impact.time * 6) * 0.54 * turn);
            continue;
          }
          if (pose.health <= 0) {
            const fall = Math.min(1, (KNOCKDOWN_SECONDS - pose.down) / 0.24);
            setTiltedPose(transformManager, person.entity, pose.x, floor + 0.14 * fall, pose.z, pose.yaw,
              -fall * 1.48, fall * 0.22);
            continue;
          }
          if (pose.recoil > 0) setTiltedPose(transformManager, person.entity, pose.x, floor, pose.z, pose.yaw, -pose.recoil * 1.25);
          else setPose(transformManager, person.entity, pose.x, floor, pose.z, pose.yaw);
        }
      } finally {
        transformManager.commitLocalTransformTransaction();
      }
      for (let slot = 0; slot < characterSet.people.length; slot += 1) {
        const index = previous.peopleSlots[slot];
        if (index < 0) continue;
        const person = characterSet.people[slot];
        const pose = people[index];
        const talking = !pose.moving && !pose.defend && !pose.recoil && pose.speaker && person.talk >= 0;
        const strike = pose.leftPunch ? person.jab : person.cross;
        const clip = talking ? person.talk : !pose.moving ? pose.defend > 0 && person.guard >= 0 ? person.guard : person.idle : pose.running ? person.run : person.walk;
        if ((pose.impact.time > 0 || pose.health <= 0) && person.down >= 0) {
          animate(person, person.down, pose.impact.time > 0 ? Math.min(0.54, (1.25 - pose.impact.time) * 1.6) :
            Math.min(0.54, KNOCKDOWN_SECONDS - pose.down));
        } else if (pose.windup > 0 && (strike >= 0 || person.punch >= 0)) {
          animate(person, strike >= 0 ? strike : person.punch,
            (1 - pose.windup / COUNTER_LENGTH) * (strike >= 0 ? COUNTER_LENGTH : person.punchDuration));
        } else animate(person, clip, pose.health <= 0 ? 0.3 : previous.time * (pose.running ? 0.95 : pose.moving ? 0.78 : 1) + 0.27 * index);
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
    previous.cameraYaw = lockStarted ? followYaw : interpolateAngle(previous.cameraYaw, followYaw, 1 - Math.exp(-8 * dt));
    const targetPitch = freeLook ? insideMall ? Math.max(-0.47, Math.min(0.50, pitch.value)) : pitch.value : 0;
    previous.cameraPitch = lockStarted ? 0 : previous.cameraPitch + (targetPitch - previous.cameraPitch) * (1 - Math.exp(-12 * dt));
    const backX = -Math.sin(previous.cameraYaw);
    const backZ = -Math.cos(previous.cameraYaw);
    const grounded = world.swimming ? city.water.surface : world.walking ? heroFloor : carFloor;
    const armed = drawnWeapon !== 'fists';
    const radius = world.walking ? (insideMall ? 3.35 : flying ? 6.6 : armed ? 4.05 : 5.2) + sprintBlend * 0.55 :
      7.2 + Math.min(2.4, Math.abs(world.speed) * 0.041);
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
    const unclampedCameraY = aimHeight + height * clearance;
    const cameraY = insideMall ? Math.min(6.38, unclampedCameraY) : unclampedCameraY;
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
    const canInteract = !world.walking || previous.door !== -1;
    const nearbyTraffic = previous.door >= 0 ? traffic[previous.door] : null;
    const drivenCar = world.trafficSeat >= 0 ? traffic[world.trafficSeat] : null;
    const parkedVehicle = previous.door === -3 ? world.trafficReturn : null;
    const vehicleLabel = nearbyTraffic?.name ?? (drivenCar && previous.door !== -3 ? drivenCar.name :
      VEHICLES[parkedVehicle?.vehicle ?? world.vehicle].name);
    const availableHarborAction = harborAction(world);
    if (previous.hudTime >= 0.18 || switching || restarting || dispatching || trainerReleased || world.checkpoint !== lastCheckpoint || world.mission !== lastMission
      || wasHurt !== (previous.hurtTime > 0)
      || world.walking !== wasWalking || world.exitRequested !== wasExiting
      || hadPace !== (world.heroPace > 0.10) || oldDoor !== previous.door || wasBoosting !== world.boosting
      || wasSwimming !== world.swimming || world.steps !== lastSteps || previous.streetSoundId !== oldSoundId ||
      harborBefore !== world.harborStage || previousHarborAction !== availableHarborAction || wasInsideMall !== insideMall) {
      previous.hudTime = 0;
      publish({
        walking: world.walking,
        canInteract,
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
        activity: galleriaActivity(world),
        harborStage: world.harborStage,
        harborAction: availableHarborAction,
        insideMall,
        upperFloor,
      });
    }
  }, [bikeParts, scooterEntity, cityAsset, expansionAsset, capeAsset, capeEntity, scene, characterSet, vehicleEntities, fleetRigs, flames, markerEntity, trafficEntities, helicopterParts, traceEntity, flashEntity, ringEntity, rippleEntity, gunEntity, wheels,
    props.initialLocation, props.allowSavedVehicle, sceneId, view, camera, paused, streetAction, equippedWeapon, harborInteraction, limitDetail, reportDetail, resetFrame,
    jobCommand, vehicleCommand, availableJobs, interaction, stick, orbit, pitch, autoRun, throttle, brake, steerLeft, steerRight,
    climb, nitroRequest, descend, trigger, engineLevel, transformManager, publish]);

  return (
    <>
      <Skybox colorInHex={lighting.sky} />
      <EnvironmentalLight key={dayPhase} source={IBL_SOURCE} intensity={lighting.ambient} />
      <Light type="directional" colorKelvin={lighting.kelvin} intensity={lighting.intensity} direction={lighting.direction} />
      {renderingEnabled && <FilamentView style={styles.view} enableTransparentRendering={false} renderCallback={renderFrame} />}
    </>
  );
}

export default function CityScene(props: SceneProps) {
  const [adaptiveDetail, setAdaptiveDetail] = useState(false);
  const affectedDevice = Platform.OS === 'android' && Platform.constants.Model === 'RMX3782';
  const loweredQuality = props.performanceMode || adaptiveDetail;
  const resolution = affectedDevice ? (loweredQuality ? REALME_REDUCED_RESOLUTION : REALME_RESOLUTION)
    : loweredQuality ? PERFORMANCE_RESOLUTION : SCENE_RESOLUTION;
  return (
    <FilamentScene backend={affectedDevice ? 'vulkan' : undefined} shadowing={false} postProcessing
      frameRateOptions={affectedDevice ? REALME_FRAME_RATE_OPTIONS : FRAME_RATE_OPTIONS}
      dynamicResolutionOptions={resolution} antiAliasing={affectedDevice || loweredQuality ? 'none' : 'FXAA'}>
      <SceneContent {...props} limitDetail={affectedDevice || props.performanceMode} onDetailChange={setAdaptiveDetail} />
    </FilamentScene>
  );
}

const styles = StyleSheet.create({
  view: {flex: 1},
});
