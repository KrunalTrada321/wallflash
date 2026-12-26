import {useCallback} from 'react';
import config from '../../../app.json';
import {useRewardedAction} from '../../Utils/useRewardedAction';

export function rewardDay(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function useCoinReward(enabled: boolean, grant: (day: string, id: string) => void) {
  const onReward = useCallback((shownAt: Date, id: string) => grant(rewardDay(shownAt), id), [grant]);
  return useRewardedAction(config.openCity.rewardedAdUnitId, enabled, onReward);
}
