import React from 'react';
import {act, create} from 'react-test-renderer';
import {useRewardedAction} from '../src/Utils/useRewardedAction';

let mockEvents;
const mockShow = jest.fn(() => Promise.resolve());

jest.mock('react-native-google-mobile-ads', () => ({
  AdEventType: {ERROR: 'error', CLOSED: 'closed'},
  RewardedAdEventType: {LOADED: 'loaded', EARNED_REWARD: 'earned'},
  RewardedAd: {
    createForAdRequest: () => {
      mockEvents = {};
      return {
        addAdEventListener: (event, listener) => {mockEvents[event] = listener;},
        load: jest.fn(),
        show: mockShow,
        removeAllListeners: jest.fn(),
      };
    },
  },
}));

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
