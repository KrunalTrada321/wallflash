import React from 'react';
import renderer, {act} from 'react-test-renderer';
import CityScene from '../../src/Games/OpenCity/CityScene';

const mockModelMounted = jest.fn();
const mockModelReleased = jest.fn();

jest.mock('react-native-filament', () => {
  const ReactModule = require('react');
  return {
    FilamentScene: ({children}) => children,
    FilamentView: () => ReactModule.createElement('NativeSurface'),
    Skybox: () => null,
    EnvironmentalLight: () => null,
    Light: () => null,
    useFilamentContext: () => ({}),
    useSyncSharedValue: value => value,
    useModel: () => {
      ReactModule.useEffect(() => {
        mockModelMounted();
        return () => mockModelReleased();
      }, []);
      return {state: 'loading'};
    },
  };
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
