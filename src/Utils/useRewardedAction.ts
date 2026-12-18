import {useCallback, useEffect, useRef, useState} from 'react';
import {AdEventType, RewardedAd, RewardedAdEventType} from 'react-native-google-mobile-ads';
type Status = 'unavailable' | 'loading' | 'ready' | 'playing' | 'retry';

let nextAttempt = 0;

export function useRewardedAction(unit: string | undefined, enabled: boolean, grant: (shownAt: Date, id: string) => void, afterClose = false) {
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
    let shownAt: Date;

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
        shownAt = new Date();
        show.current = null;
        setStatus('playing');
        ad.show().catch(fail);
      };
    });
    ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
      if (shown && !earned) {
        earned = true;
        if (!afterClose || (closed && !detached && mounted.current)) grant(shownAt, id);
        if (closed) dispose();
      }
    });
    ad.addAdEventListener(AdEventType.ERROR, fail);
    ad.addAdEventListener(AdEventType.CLOSED, () => {
      if (closed) return;
      closed = true;
      show.current = null;
      if (!detached && mounted.current) {
        if (earned) {
          if (afterClose) grant(shownAt, id);
          setRetry(value => value + 1);
        } else setStatus('retry');
      }
      if (earned) dispose();
      else {
        if (cleanup) clearTimeout(cleanup);
        cleanup = setTimeout(dispose, 30_000);
      }
    });
    try {
      ad.load();
    } catch {
      fail();
    }
    return () => {
      detached = true;
      show.current = null;
      if (!shown || earned) dispose();
      else {
        if (cleanup) clearTimeout(cleanup);
        cleanup = setTimeout(dispose, 30_000);
      }
    };
  }, [afterClose, enabled, grant, retry, unit]);
  const watch = useCallback(() => {
    if (status === 'retry') setRetry(value => value + 1);
    else show.current?.();
  }, [status]);
  return {status, watch};
}
