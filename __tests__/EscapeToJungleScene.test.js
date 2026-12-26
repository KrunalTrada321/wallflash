jest.mock('../src/assets/game/escape-to-jungle/yard.glb', () => 1);
jest.mock('../src/assets/game/escape-to-jungle/riverworks.glb', () => 1);
jest.mock('../src/assets/game/escape-to-jungle/trail.glb', () => 1);
jest.mock('../src/assets/game/escape-to-jungle/boar.glb', () => 1);
jest.mock('../src/assets/game/escape-to-jungle/kingfisher.glb', () => 1);
jest.mock('../src/assets/game/escape-to-jungle/monkey.glb', () => 1);
jest.mock('../src/assets/game/jungle-run/rainforest.glb', () => 1);
jest.mock('../src/assets/game/jungle-run/rainforest-distance.glb', () => 1);
jest.mock('../src/assets/game/jungle-run/waterfall.glb', () => 1);
jest.mock('../src/assets/game/jungle-run/river-water.glb', () => 1);
jest.mock('../src/assets/game/jungle-run/block.glb', () => 1);
jest.mock('../src/assets/game/jungle-run/root.glb', () => 1);
jest.mock('../src/assets/game/jungle-run/encounter-gate.glb', () => 1);
jest.mock('../src/assets/game/jungle-run/stone-deck.glb', () => 1);
jest.mock('../src/assets/game/escape-to-jungle/indicator.glb', () => 1);
jest.mock('../src/assets/game/jungle-run/coin.glb', () => 1);
jest.mock('../src/assets/game/jungle-run/ranger.glb', () => 1);
jest.mock('../src/assets/game/jungle-run/amber.glb', () => 1);
jest.mock('../src/assets/game/jungle-run/river.glb', () => 1);
jest.mock('../src/assets/game/jungle-run/orchid.glb', () => 1);

import React from 'react';
import renderer, {act} from 'react-test-renderer';
import EscapeScene from '../src/Games/EscapeToJungle/EscapeScene';
import {freshCheckpoint, LEVEL} from '../src/Games/EscapeToJungle/level';

const mockWorkletEffect = jest.fn();
const mockEntity = {id: 1};
const mockAnimator = {
  getAnimationCount: () => 2,
  getAnimationName: index => ['idle', 'walk'][index],
  getAnimationDuration: () => 1,
  applyAnimation: jest.fn(),
  updateBoneMatrices: jest.fn(),
  resetBoneMatrices: jest.fn(),
};
const mockAsset = {
  getRoot: () => mockEntity, getFirstEntityByName: () => mockEntity,
  getAssetInstances: () => Array.from({length: 5}, () => ({getRoot: () => mockEntity})),
  createAnimator: () => mockAnimator,
};
const mockTransform = {
  openLocalTransformTransaction: jest.fn(), commitLocalTransformTransaction: jest.fn(),
  setEntityPosition: jest.fn(), setEntityScale: jest.fn(), setEntityRotation: jest.fn(),
};
const mockCamera = {lookAt: jest.fn(), setProjection: jest.fn()};

jest.mock('react-native-filament', () => {
  const ReactModule = require('react');
  const getContext = () => ({
    engine: {setAutomaticInstancingEnabled: () => {}}, scene: {}, lightManager: {}, nameComponentManager: {},
    renderer: {setClearContent: () => {}}, renderableManager: {}, transformManager: mockTransform,
    camera: mockCamera, view: {getAspectRatio: () => 1.78},
  });
  return {
    FilamentScene: ({children}) => children,
    FilamentView: ({renderCallback}) => ReactModule.createElement('NativeSurface', {renderCallback}),
    EnvironmentalLight: () => null, Skybox: () => null,
    useModel: () => ({state: 'loaded', asset: mockAsset}),
    useEntityInScene: () => {}, useLightEntity: () => mockEntity, useConfigureAssetShadow: () => {},
    useWorkletEffect: callback => mockWorkletEffect(callback),
    useFilamentContext: getContext, useSyncSharedValue: value => value,
  };
});
jest.mock('react-native-worklets-core', () => {
  const ReactModule = require('react');
  return {useRunOnJS: callback => callback, useSharedValue: value => ReactModule.useRef({value}).current};
});

test('the landscape scene initializes the saved checkpoint, draws it, and resumes after a surface change', () => {
  const start = {...freshCheckpoint(), attempt: 'resume', gate: true, bridge: true, checkpoint: 2, detent: 2};
  const onReady = jest.fn(), onHud = jest.fn();
  const props = {start, onReady, onHud, outfit: 'ranger', reducedMotion: false, performance: false, hintPuzzle: null,
    look: {value: {yaw: 0, pitch: 0}}, paused: {value: true}, move: {value: {x: 0, y: 0}}, command: {value: {id: 0, kind: 'recenter'}}};
  let tree;
  act(() => { tree = renderer.create(<EscapeScene rendering {...props} />); });
  const initialize = mockWorkletEffect.mock.calls.find(([callback]) => callback.__closure.serializedStart)[0];
  const cleanup = initialize();
  try {
    const frame = () => tree.root.findByType('NativeSurface').props.renderCallback({timeSinceLastFrame: 1 / 60});
    expect(frame()).toBeUndefined();
    expect(onReady).toHaveBeenCalledWith(start.attempt);
    expect(onHud).toHaveBeenCalledWith(start.attempt, expect.objectContaining({checkpoint: expect.objectContaining({checkpoint: 2})}));
    expect(mockTransform.setEntityPosition).toHaveBeenCalledWith(mockEntity,
      [LEVEL.checkpoints[2].x, 0, LEVEL.checkpoints[2].z], true);
    expect(mockCamera.setProjection).toHaveBeenCalledWith(48, 1.78, .18, 104, 'vertical');
    expect(frame()).toBe(false);
    act(() => tree.update(<EscapeScene rendering={false} {...props} />));
    expect(tree.root.findAllByType('NativeSurface')).toHaveLength(0);
    act(() => tree.update(<EscapeScene rendering {...props} />));
    expect(frame()).toBeUndefined();
    expect(onReady).toHaveBeenCalledTimes(1);
  } finally {
    cleanup();
    act(() => tree.unmount());
  }
});
