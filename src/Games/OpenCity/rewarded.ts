import {useCallback, useEffect, useRef, useState} from 'react';
import {AdEventType, RewardedAd, RewardedAdEventType, TestIds} from 'react-native-google-mobile-ads';
import config from '../../../app.json';
import {AD_COINS} from './progress';

type Status = 'unavailable' | 'loading' | 'ready' | 'playing' | 'retry';
const unit = __DEV__ ? TestIds.REWARDED : config.openCity.rewardedAdUnitId;
let nextAttempt = 0;

export function rewardDay() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function useCoinReward(enabled: boolean, grant: (day: string, id: string) => void) {
  const [status, setStatus] = useState<Status>(unit ? 'loading' : 'unavailable');
  const [retry, setRetry] = useState(0);
  const show = useRef<(() => void) | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {mounted.current = false;};
  }, []);
  useEffect(() => {
    if (!unit || !enabled) return;
    const id = `${Date.now()}-${++nextAttempt}`;
    const ad = RewardedAd.createForAdRequest(unit);
    let shown = false;
    let closed = false;
    let earned = false;
    let detached = false;
    let cleanup: ReturnType<typeof setTimeout> | undefined;
    let day = '';

    function dispose() {
      if (cleanup) clearTimeout(cleanup);
      ad.removeAllListeners();
    }

    function fail() {
      closed = true;
      show.current = null;
      if (!detached) setStatus('retry');
      dispose();
    }

    setStatus('loading');
    ad.addAdEventListener(RewardedAdEventType.LOADED, () => {
      if (detached || closed) return;
      setStatus('ready');
      show.current = () => {
        if (shown || detached || closed) return;
        shown = true;
        day = rewardDay();
        show.current = null;
        setStatus('playing');
        ad.show().catch(fail);
      };
    });
    ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, reward => {
      if (shown && !earned && (__DEV__ || reward.amount === AD_COINS)) {
        earned = true;
        grant(day, id);
        if (closed) dispose();
      }
    });
    ad.addAdEventListener(AdEventType.ERROR, fail);
    ad.addAdEventListener(AdEventType.CLOSED, () => {
      closed = true;
      show.current = null;
      if (!detached && mounted.current) setStatus('retry');
      if (earned) dispose();
      else {
        if (cleanup) clearTimeout(cleanup);
        cleanup = setTimeout(dispose, 30_000);
      }
    });
    ad.load();
    return () => {
      detached = true;
      show.current = null;
      if (!shown || earned) dispose();
      else {
        if (cleanup) clearTimeout(cleanup);
        cleanup = setTimeout(dispose, 30_000);
      }
    };
  }, [enabled, grant, retry]);
  const watch = useCallback(() => {
    if (status === 'retry') setRetry(value => value + 1);
    else show.current?.();
  }, [status]);
  return {status, watch};
}
