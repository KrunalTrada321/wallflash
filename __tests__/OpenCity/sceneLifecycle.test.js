import React from 'react';
import {Platform} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import CityScene from '../../src/Games/OpenCity/CityScene';
import {OUTFITS} from '../../src/Games/OpenCity/outfits';
import {ANIMAL_ROUTES, animalPose} from '../../src/Games/OpenCity/CityAnimals';
import {freeSpace} from '../../src/Games/OpenCity/simulation';

jest.mock('../../src/assets/game/open-city/scene/city_expansion.glb', () => 1);
jest.mock('../../src/assets/game/open-city/scene/flight_cape.glb', () => 2);
jest.mock('../../src/assets/game/open-city/scene/player-npc-04.glb', () => 3);
jest.mock('../../src/assets/game/open-city/scene/stunt_ramps.glb', () => 4);
jest.mock('../../src/assets/game/open-city/scene/traffic_signals.glb', () => 5);
jest.mock('../../src/assets/game/open-city/scene/player_bikes.glb', () => 6);
jest.mock('../../src/assets/game/open-city/scene/westhaven.glb', () => 7);
jest.mock('../../src/assets/game/open-city/scene/city_sky.glb', () => 8);
jest.mock('../../src/assets/game/open-city/scene/passenger_jet.glb', () => 9);
jest.mock('../../src/assets/game/open-city/scene/taildragger.glb', () => 10);
jest.mock('../../src/assets/game/open-city/scene/traffic_distance.glb', () => 11);
jest.mock('../../src/assets/game/open-city/scene/private_jet.glb', () => 12);
jest.mock('../../src/assets/game/open-city/scene/city_dog.glb', () => 13);
jest.mock('../../src/assets/game/open-city/scene/city_cat.glb', () => 14);
jest.mock('../../src/assets/game/open-city/scene/city_horse.glb', () => 15);
jest.mock('../../src/assets/game/open-city/scene/city_rabbit.glb', () => 16);
jest.mock('../../src/Games/OpenCity/CrowdModels', () => ({
  __esModule: true,
  default: function MockCrowdModels({onAsset}) {
    const {useEffect} = require('react');
    const asset = mockSceneAsset;
    useEffect(() => {
      if (asset) {
        onAsset(0, asset);
        onAsset(1, asset);
      }
    }, [asset, onAsset]);
    return null;
  },
  CROWD_MODEL_COUNT: 2, CROWD_COPIES: 2, CROWD_CAPACITY: 4, VISIBLE_CROWD_LIMIT: 4,
}));

const mockModelMounted = jest.fn();
const mockModelReleased = jest.fn();
const mockWorkletEffect = jest.fn();
const mockEnvironmentMounted = jest.fn();
let mockHero;
let mockContext;
let mockSceneAsset;

beforeEach(() => {
  mockModelMounted.mockClear();
  mockModelReleased.mockClear();
  mockWorkletEffect.mockClear();
  mockEnvironmentMounted.mockClear();
  mockHero = undefined;
  mockContext = {};
  mockSceneAsset = undefined;
});

jest.mock('react-native-filament', () => {
  const ReactModule = require('react');
  return {
    FilamentScene: ({children, antiAliasing, dynamicResolutionOptions, postProcessing}) =>
      ReactModule.createElement('NativeScene', {antiAliasing, dynamicResolutionOptions, postProcessing}, children),
    FilamentView: ({renderCallback}) => ReactModule.createElement('NativeSurface', {renderCallback}),
    Skybox: ({colorInHex}) => ReactModule.createElement('NativeSkybox', {colorInHex}),
    EnvironmentalLight: ({intensity}) => {
      ReactModule.useEffect(() => {mockEnvironmentMounted();}, []);
      return ReactModule.createElement('NativeIndirectLight', {intensity});
    },
    useEntityInScene: jest.fn(),
    useLightEntity: jest.fn(),
    useFilamentContext: () => mockContext,
    useSyncSharedValue: value => value,
    useWorkletEffect: effect => mockWorkletEffect(effect),
    useModel: source => {
      ReactModule.useEffect(() => {
        mockModelMounted();
        return () => mockModelReleased();
      }, []);
      const asset = source === 3 && mockHero || (![5, 8, 13, 14, 15, 16].includes(source) && mockSceneAsset);
      return asset ? {state: 'loaded', asset, rootEntity: {id: 1}} : {state: 'loading'};
    },
  };
});

test('all four animal routes stay on walkable land', () => {
  for (const route of ANIMAL_ROUTES) {
    for (let time = 0; time < 28; time += .25) {
      const {x, z} = animalPose(route, time);
      expect(freeSpace(x, z, .35)).toBe(true);
    }
  }
});

test('wearing an outfit updates the player clothes and accessories without replacing the hero', () => {
  const shirt = {setFloat4Parameter: jest.fn()};
  const pants = {setFloat4Parameter: jest.fn()};
  const body = {id: 1, name: 'BaseHuman'};
  const sunglasses = {id: 2, name: 'Sunglasses'};
  const hero = {getEntities: () => [body, sunglasses]};
  const rider = {
    getEntities: () => [],
    createAnimator: () => ({getAnimationCount: () => 0, getAnimationDuration: () => 1}),
    getRoot: () => ({id: 3}),
  };
  mockHero = {getAssetInstances: () => [hero, rider, rider, rider]};
  mockContext = {
    nameComponentManager: {getEntityName: entity => entity.name},
    renderableManager: {getMaterialInstanceAt: (entity, index) => entity === body && [undefined, shirt, pants][index]},
    scene: {addEntity: jest.fn(), removeEntity: jest.fn()},
  };
  const props = {
    initialPickup: null, initialLocation: null, allowSavedVehicle: false,
    resumeHarborStage: 'pickup', performanceMode: false, renderingEnabled: false,
    onAssetsLoaded: jest.fn(), onHud: jest.fn(),
  };
  let tree;
  act(() => { tree = renderer.create(<CityScene {...props} equippedOutfit="track" />); });
  mockWorkletEffect.mock.calls.find(([effect]) => effect.__closure.shirt)[0]();
  expect(shirt.setFloat4Parameter).toHaveBeenCalledWith('baseColorFactor', OUTFITS.track.shirt);
  expect(pants.setFloat4Parameter).toHaveBeenCalledWith('baseColorFactor', OUTFITS.track.pants);
  expect(mockContext.scene.removeEntity).toHaveBeenCalledWith(sunglasses);

  mockWorkletEffect.mockClear();
  act(() => { tree.update(<CityScene {...props} equippedOutfit="original" />); });
  mockWorkletEffect.mock.calls.find(([effect]) => effect.__closure.shirt)[0]();
  expect(mockContext.scene.addEntity).toHaveBeenCalledWith(sunglasses);
  expect(mockModelReleased).not.toHaveBeenCalled();
  act(() => { tree.unmount(); });
});

test('the scene keeps a single ambient light while assets are loading', () => {
  jest.useFakeTimers();
  let tree;
  try {
    act(() => { tree = renderer.create(<CityScene initialPickup={null} initialLocation={null}
      allowSavedVehicle={false} resumeHarborStage="pickup" performanceMode={false} renderingEnabled
      onAssetsLoaded={jest.fn()} onHud={jest.fn()} />); });
    const ambient = tree.root.findByType('NativeIndirectLight').props.intensity;

    act(() => jest.advanceTimersByTime(180_000));

    expect(ambient).toBeGreaterThan(0);
    expect(tree.root.findByType('NativeIndirectLight').props.intensity).toBe(ambient);
    expect(mockEnvironmentMounted).toHaveBeenCalledTimes(1);
    expect(tree.root.findAllByType('NativeSurface')).toHaveLength(0);
  } finally {
    if (tree) act(() => { tree.unmount(); });
    jest.useRealTimers();
  }
});

jest.mock('react-native-worklets-core', () => {
  const ReactModule = require('react');
  return {
    useSharedValue: value => ReactModule.useRef({value}).current,
    useRunOnJS: callback => callback,
  };
});

test('a car call stays queued under the wallet and dispatches once on resume', () => {
  const noop = () => {};
  const instance = {
    getRoot: () => ({id: 1}),
    getEntities: () => [],
    createAnimator: () => ({
      getAnimationCount: () => 0, getAnimationDuration: () => 1,
      applyAnimation: noop, updateBoneMatrices: noop,
    }),
  };
  mockSceneAsset = {
    getFirstEntityByName: () => ({id: 1}),
    getAssetInstances: () => [instance, instance, instance, instance],
  };
  mockContext = {
    camera: {setLensProjection: noop, lookAt: noop},
    view: {getAspectRatio: () => 2},
    scene: {addEntities: jest.fn(), removeEntities: jest.fn()},
    renderer: {setClearContent: noop},
    lightManager: {setIntensity: noop, setColor: noop},
    choreographer: {stop: jest.fn()},
    transformManager: {
      getTransform: () => ({translation: [0, 0, 0]}),
      setEntityPosition: noop, setEntityRotation: noop, setEntityScale: noop,
      openLocalTransformTransaction: noop, commitLocalTransformTransaction: noop,
    },
  };
  const paused = {value: true};
  const vehicleCommand = {value: ''};
  const onHud = jest.fn();
  const onReady = jest.fn();
  const idle = {value: 0};
  let tree;
  const game = renderingEnabled => <CityScene initialPickup={null} initialLocation={null}
    resumeHarborStage="pickup" renderingEnabled={renderingEnabled} onAssetsLoaded={noop} onHud={onHud} onReady={onReady}
    paused={paused} vehicleCommand={vehicleCommand} interaction={idle} harborInteraction={idle}
    jobCommand={{value: {serial: 0}}} availableJobs={{value: []}} engineLevel={idle}
    streetAction={{value: {id: 0}}} equippedWeapon={{value: 'fists'}} joystick={{value: {x: 0, y: 0}}}
    orbit={idle} pitch={idle} autoRun={idle} throttle={idle} brake={idle} steerLeft={idle} steerRight={idle}
    climb={idle} nitroRequest={idle} descend={idle} trigger={{value: {id: 0, held: false}}} />;
  act(() => { tree = renderer.create(game(true)); });
  const initialize = mockWorkletEffect.mock.calls.find(([effect]) => effect.__closure.initialState)[0];
  const cleanup = initialize();
  try {
    const renderCallback = frameInfo => tree.root.findByType('NativeSurface').props.renderCallback(frameInfo);
    const frame = {timeSinceLastFrame: 1 / 60};
    renderCallback(frame);
    expect(mockContext.scene.addEntities).toHaveBeenCalled();
    for (let i = 0; i < 3; i += 1) expect(renderCallback(frame)).toBeUndefined();
    expect(onReady).not.toHaveBeenCalled();
    expect(renderCallback(frame)).toBeUndefined();
    expect(onReady).toHaveBeenCalledTimes(1);
    onHud.mockClear();

    vehicleCommand.value = JSON.stringify({serial: 1, vehicle: 'touring', pad: -1});
    expect(renderCallback(frame)).toBe(false);
    expect(mockContext.choreographer.stop).not.toHaveBeenCalled();
    expect(onHud).not.toHaveBeenCalled();

    act(() => { tree.update(game(false)); });
    act(() => { tree.update(game(true)); });
    expect(renderCallback(frame)).toBeUndefined();
    expect(renderCallback(frame)).toBe(false);
    expect(onHud).not.toHaveBeenCalled();

    paused.value = false;
    renderCallback(frame);
    expect(onHud).toHaveBeenLastCalledWith(expect.objectContaining({
      vehicle: 'touring', walking: true, dispatchSerial: 1, dispatchSucceeded: true,
    }));
    onHud.mockClear();
    renderCallback(frame);
    expect(onHud).not.toHaveBeenCalled();
  } finally {
    cleanup();
    act(() => { tree.unmount(); });
  }
});

test('waits for city models before opening the surface and keeps them mounted in background', () => {
  const props = {
    initialPickup: null, initialLocation: null, allowSavedVehicle: false,
    resumeHarborStage: 'pickup', performanceMode: true, renderingEnabled: true,
    onAssetsLoaded: jest.fn(), onHud: jest.fn(),
  };
  let tree;
  act(() => { tree = renderer.create(<CityScene {...props} />); });
  const modelCount = mockModelMounted.mock.calls.length;
  expect(modelCount).toBeGreaterThan(0);
  expect(tree.root.findAllByType('NativeSurface')).toHaveLength(0);

  const instance = {
    getRoot: () => ({id: 1}),
    getEntities: () => [],
    createAnimator: () => ({getAnimationCount: () => 0, getAnimationDuration: () => 1}),
  };
  mockSceneAsset = {
    getFirstEntityByName: () => ({id: 1}),
    getAssetInstances: () => [instance, instance, instance, instance],
  };
  mockContext = {transformManager: {getTransform: () => ({translation: [0, 0, 0]})}};
  act(() => { tree.update(<CityScene {...props} />); });
  expect(tree.root.findAllByType('NativeSurface')).toHaveLength(1);
  expect(tree.root.findByType('NativeScene').props.antiAliasing).toBe('none');
  expect(tree.root.findByType('NativeScene').props.dynamicResolutionOptions).toMatchObject({
    enabled: true, minScale: [0.85, 0.85], maxScale: [1, 1],
  });

  const surface = tree.root.findByType('NativeSurface');
  act(() => { tree.update(<CityScene {...props} performanceMode={false} />); });
  expect(tree.root.findByType('NativeScene').props.antiAliasing).toBe('FXAA');
  expect(tree.root.findByType('NativeScene').props.dynamicResolutionOptions).toMatchObject({
    enabled: true, minScale: [0.9, 0.9], maxScale: [1, 1],
  });
  expect(tree.root.findByType('NativeSurface')).toBe(surface);

  act(() => { tree.update(<CityScene {...props} renderingEnabled={false} />); });
  expect(tree.root.findAllByType('NativeSurface')).toHaveLength(0);
  expect(mockModelReleased).not.toHaveBeenCalled();

  act(() => { tree.update(<CityScene {...props} />); });
  expect(tree.root.findAllByType('NativeSurface')).toHaveLength(1);
  expect(mockModelMounted).toHaveBeenCalledTimes(modelCount);
  act(() => { tree.unmount(); });
  expect(mockModelReleased).toHaveBeenCalledTimes(modelCount);
});

test('Android uses fixed resolution and bypasses post-processing in Performance mode', () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  const props = {
    initialPickup: null, initialLocation: null, allowSavedVehicle: false,
    resumeHarborStage: 'pickup', renderingEnabled: false,
    onAssetsLoaded: jest.fn(), onHud: jest.fn(),
  };
  let tree;
  try {
    act(() => { tree = renderer.create(<CityScene {...props} performanceMode={false} />); });
    expect(tree.root.findByType('NativeScene').props).toMatchObject({
      dynamicResolutionOptions: {enabled: true, minScale: [0.9, 0.9]}, postProcessing: true, antiAliasing: 'FXAA',
    });

    act(() => { tree.update(<CityScene {...props} performanceMode />); });
    expect(tree.root.findByType('NativeScene').props).toMatchObject({
      dynamicResolutionOptions: {enabled: true, minScale: [0.85, 0.85]}, postProcessing: false, antiAliasing: 'none',
    });
    expect(mockModelReleased).not.toHaveBeenCalled();
  } finally {
    if (tree) act(() => { tree.unmount(); });
    platform.restore();
  }
});
