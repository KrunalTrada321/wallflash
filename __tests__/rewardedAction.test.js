import React from 'react';
import {act, create} from 'react-test-renderer';
import {AppState} from 'react-native';
import {useAdsPrivacy} from '../src/Utils/AdsPrivacy';
import {useRewardedAction} from '../src/Utils/useRewardedAction';

let mockEvents;
const mockShow = jest.fn(() => Promise.resolve());

jest.mock('react-native-google-mobile-ads', () => ({
  AdEventType: {ERROR: 'error', CLOSED: 'closed', OPENED: 'opened', PAID: 'paid'},
  RewardedAdEventType: {LOADED: 'loaded', EARNED_REWARD: 'earned'},
  RewardedAd: {
    createForAdRequest: () => {
      mockEvents = {};
      return {
        addAdEventListener: (event, listener) => {mockEvents[event] = listener;},
        addAdEventsListener: listener => {mockEvents.all = listener;},
        load: jest.fn(),
        show: mockShow,
        removeAllListeners: jest.fn(),
      };
    },
  },
}));

const originalAppState = AppState.currentState;

beforeEach(() => {
  mockEvents = undefined;
  AppState.currentState = 'active';
  useAdsPrivacy.setState({canRequestAds: true});
});

afterEach(() => {
  AppState.currentState = originalAppState;
  useAdsPrivacy.setState({canRequestAds: false});
});

test('rewarded requests wait for the consent gate', () => {
  useAdsPrivacy.setState({canRequestAds: false});
  const grant = jest.fn();
  let action;
  let tree;
  function Harness() {
    action = useRewardedAction('test-unit', true, grant);
    return null;
  }

  act(() => {tree = create(<Harness />);});
  try {
    expect(mockEvents).toBeUndefined();
    expect(action.status).toBe('unavailable');
    act(() => useAdsPrivacy.setState({canRequestAds: true}));
    expect(mockEvents.loaded).toEqual(expect.any(Function));
    act(mockEvents.loaded);
    expect(action.status).toBe('ready');
  } finally {
    act(() => tree.unmount());
  }
});

test.each([['earned', 'closed'], ['closed', 'earned']])(
  'unlocks a wallpaper setup only after both %s and %s',
  (first, second) => {
    const grant = jest.fn();
    let action;
    let tree;
    function Harness() {
      action = useRewardedAction('test-unit', true, grant, true);
      return null;
    }

    act(() => {tree = create(<Harness />);});
    const events = mockEvents;
    try {
      act(events.loaded);
      act(action.watch);
      act(events[first]);
      expect(grant).not.toHaveBeenCalled();
      act(events[second]);
      expect(grant).toHaveBeenCalledTimes(1);
    } finally {
      act(() => tree.unmount());
    }
  },
);

test('a rewarded wallet settles once after leaving the screen and can report the paid event', () => {
  const grant = jest.fn();
  const telemetry = {paid: jest.fn(), opened: jest.fn(), skipped: jest.fn()};
  let action;
  let tree;
  function Harness() {
    action = useRewardedAction('test-unit', true, grant, false, telemetry);
    return null;
  }
  act(() => {tree = create(<Harness />);});
  const events = mockEvents;
  act(events.loaded);
  act(action.watch);
  act(events.opened);
  const impression = {value: .003, currency: 'USD', precision: 1};
  act(() => events.all({type: 'paid', payload: impression}));
  act(() => tree.unmount());
  act(events.closed);
  expect(grant).not.toHaveBeenCalled();
  act(events.earned);
  act(events.earned);
  expect(grant).toHaveBeenCalledTimes(1);
  expect(telemetry.paid).toHaveBeenCalledWith(expect.any(String), impression);
  expect(telemetry.opened).toHaveBeenCalledTimes(1);
  expect(telemetry.skipped).not.toHaveBeenCalled();
});

test('skips and load errors do not credit a rewarded wallet', () => {
  jest.useFakeTimers();
  const grant = jest.fn();
  const telemetry = {paid: jest.fn(), skipped: jest.fn(), failed: jest.fn()};
  let action;
  let tree;
  function Harness() {
    action = useRewardedAction('test-unit', true, grant, false, telemetry);
    return null;
  }
  try {
    act(() => {tree = create(<Harness />);});
    act(mockEvents.error);
    expect(action.status).toBe('retry');
    expect(telemetry.failed).toHaveBeenCalledWith(expect.any(String), false);
    act(action.watch);
    act(mockEvents.loaded);
    act(action.watch);
    act(mockEvents.closed);
    act(() => jest.advanceTimersByTime(30_000));
    expect(telemetry.skipped).toHaveBeenCalledTimes(1);
    expect(grant).not.toHaveBeenCalled();
  } finally {
    if (tree) act(() => tree.unmount());
    jest.useRealTimers();
  }
});
