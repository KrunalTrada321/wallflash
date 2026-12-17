import React from 'react';
import renderer, {act} from 'react-test-renderer';
import CityScene from '../../src/Games/OpenCity/CityScene';
import {OUTFITS} from '../../src/Games/OpenCity/outfits';

jest.mock('../../src/assets/game/open-city/scene/city_expansion.glb', () => 1);
jest.mock('../../src/assets/game/open-city/scene/flight_cape.glb', () => 2);
jest.mock('../../src/assets/game/open-city/scene/player-npc-04.glb', () => 3);
jest.mock('../../src/assets/game/open-city/scene/pedestrian-npc-01.glb', () => 4);
jest.mock('../../src/assets/game/open-city/scene/pedestrian-npc-07.glb', () => 5);

const mockModelMounted = jest.fn();
const mockModelReleased = jest.fn();
const mockWorkletEffect = jest.fn();
let mockHero;
let mockContext;

beforeEach(() => {
  mockModelMounted.mockClear();
  mockModelReleased.mockClear();
  mockWorkletEffect.mockClear();
  mockHero = undefined;
  mockContext = {};
});

jest.mock('react-native-filament', () => {
  const ReactModule = require('react');
  return {
    FilamentScene: ({children}) => children,
    FilamentView: () => ReactModule.createElement('NativeSurface'),
    Skybox: ({colorInHex}) => ReactModule.createElement('NativeSkybox', {colorInHex}),
    EnvironmentalLight: ({intensity}) => ReactModule.createElement('NativeIndirectLight', {intensity}),
    Light: ({intensity}) => ReactModule.createElement('NativeDirectionalLight', {intensity}),
    useFilamentContext: () => mockContext,
    useSyncSharedValue: value => value,
    useWorkletEffect: effect => mockWorkletEffect(effect),
    useModel: source => {
      ReactModule.useEffect(() => {
        mockModelMounted();
        return () => mockModelReleased();
      }, []);
      return mockHero && source === 3
        ? {state: 'loaded', asset: mockHero} : {state: 'loading'};
    },
  };
});

test('wearing an outfit updates the player clothes and accessories without replacing the hero', () => {
  const shirt = {setFloat4Parameter: jest.fn()};
  const pants = {setFloat4Parameter: jest.fn()};
  const body = {id: 1};
  const sunglasses = {id: 2};
  mockHero = {getFirstEntityByName: name => ({BaseHuman: body, Sunglasses: sunglasses})[name]};
  mockContext = {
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
  mockWorkletEffect.mock.calls[0][0]();
  expect(shirt.setFloat4Parameter).toHaveBeenCalledWith('baseColorFactor', OUTFITS.track.shirt);
  expect(pants.setFloat4Parameter).toHaveBeenCalledWith('baseColorFactor', OUTFITS.track.pants);
  expect(mockContext.scene.removeEntity).toHaveBeenCalledWith(sunglasses);

  mockWorkletEffect.mockClear();
  act(() => { tree.update(<CityScene {...props} equippedOutfit="original" />); });
  mockWorkletEffect.mock.calls[0][0]();
  expect(mockContext.scene.addEntity).toHaveBeenCalledWith(sunglasses);
  expect(mockModelReleased).not.toHaveBeenCalled();
  act(() => { tree.unmount(); });
});

test('the night cycle uses a black sky and keeps the scene lit', () => {
  jest.useFakeTimers();
  let tree;
  try {
    act(() => { tree = renderer.create(<CityScene initialPickup={null} initialLocation={null}
      allowSavedVehicle={false} resumeHarborStage="pickup" performanceMode={false} renderingEnabled
      onAssetsLoaded={jest.fn()} onHud={jest.fn()} />); });
    const daySky = tree.root.findByType('NativeSkybox').props.colorInHex;
    const dayLight = tree.root.findByType('NativeDirectionalLight').props.intensity;
    expect(daySky).not.toBe('#000000');

    act(() => jest.advanceTimersByTime(180_000));

    expect(tree.root.findByType('NativeSkybox').props.colorInHex).toBe('#000000');
    expect(tree.root.findByType('NativeIndirectLight').props.intensity).toBeGreaterThan(0);
    const nightLight = tree.root.findByType('NativeDirectionalLight').props.intensity;
    expect(nightLight).toBeGreaterThan(0);
    expect(nightLight).toBeLessThan(dayLight);
    expect(tree.root.findAllByType('NativeSurface')).toHaveLength(1);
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

test('suspends the native surface in background while keeping scene models mounted', () => {
  const props = {
    initialPickup: null, initialLocation: null, allowSavedVehicle: false,
    resumeHarborStage: 'pickup', performanceMode: true, renderingEnabled: true,
    onAssetsLoaded: jest.fn(), onHud: jest.fn(),
  };
  let tree;
  act(() => { tree = renderer.create(<CityScene {...props} />); });
  const modelCount = mockModelMounted.mock.calls.length;
  expect(modelCount).toBeGreaterThan(0);
  expect(tree.root.findAllByType('NativeSurface')).toHaveLength(1);

  act(() => { tree.update(<CityScene {...props} renderingEnabled={false} />); });
  expect(tree.root.findAllByType('NativeSurface')).toHaveLength(0);
  expect(mockModelReleased).not.toHaveBeenCalled();

  act(() => { tree.update(<CityScene {...props} />); });
  expect(tree.root.findAllByType('NativeSurface')).toHaveLength(1);
  expect(mockModelMounted).toHaveBeenCalledTimes(modelCount);
  act(() => { tree.unmount(); });
  expect(mockModelReleased).toHaveBeenCalledTimes(modelCount);
});
