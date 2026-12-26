import React from 'react';
import {Animated, Pressable} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import CityLoading from '../../src/Games/OpenCity/CityLoading';

jest.mock('../../src/Games/OpenCity/CityScene', () => ({CITY_ASSET_COUNT: 44}));
jest.mock('react-native-linear-gradient', () => 'Gradient');
jest.mock('react-native-vector-icons/Ionicons', () => 'Icon');

test('opens the lobby when its cover loads and waits for Play before preparing the city', () => {
  const onLobbyReady = jest.fn();
  const play = jest.fn();
  const finish = jest.fn();
  const back = jest.fn();
  const retry = jest.fn();
  const props = {assets: 0, ready: false, failed: false, continuing: false, onLobbyReady, play, finish, back, retry};
  let tree;

  act(() => { tree = renderer.create(<CityLoading {...props} phase="boot" />); });
  expect(tree.root.findAllByType(Pressable)).toHaveLength(1);
  act(() => tree.root.findByType(Animated.Image).props.onLoadEnd());
  expect(onLobbyReady).toHaveBeenCalledTimes(1);
  expect(play).not.toHaveBeenCalled();

  act(() => tree.update(<CityLoading {...props} phase="lobby" continuing />));
  expect(finish).not.toHaveBeenCalled();
  act(() => tree.root.findAllByType(Pressable)[1].props.onPress());
  expect(play).toHaveBeenCalledTimes(1);

  act(() => tree.update(<CityLoading {...props} phase="loading" assets={32} />));
  expect(finish).not.toHaveBeenCalled();
  act(() => tree.update(<CityLoading {...props} phase="loading" failed />));
  act(() => tree.root.findAllByType(Pressable)[1].props.onPress());
  expect(retry).toHaveBeenCalledTimes(1);
  expect(finish).not.toHaveBeenCalled();

  act(() => tree.update(<CityLoading {...props} phase="loading" assets={44} ready />));
  expect(finish).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});
