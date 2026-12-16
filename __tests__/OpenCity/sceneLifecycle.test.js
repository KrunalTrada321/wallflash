import React from 'react';
import renderer, {act} from 'react-test-renderer';
import CityScene from '../../src/Games/OpenCity/CityScene';

const mockModelMounted = jest.fn();
const mockModelReleased = jest.fn();

beforeEach(() => {
  mockModelMounted.mockClear();
  mockModelReleased.mockClear();
});

jest.mock('react-native-filament', () => {
  const ReactModule = require('react');
  return {
    FilamentScene: ({children}) => children,
    FilamentView: () => ReactModule.createElement('NativeSurface'),
    Skybox: ({colorInHex}) => ReactModule.createElement('NativeSkybox', {colorInHex}),
    EnvironmentalLight: ({intensity}) => ReactModule.createElement('NativeIndirectLight', {intensity}),
    Light: ({intensity}) => ReactModule.createElement('NativeDirectionalLight', {intensity}),
    useFilamentContext: () => ({}),
    useSyncSharedValue: value => value,
    useWorkletEffect: () => {},
    useModel: () => {
      ReactModule.useEffect(() => {
        mockModelMounted();
        return () => mockModelReleased();
      }, []);
      return {state: 'loading'};
    },
  };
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
