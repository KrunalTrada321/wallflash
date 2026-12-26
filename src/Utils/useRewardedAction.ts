import {useCallback, useEffect, useRef, useState} from 'react';
import {AdEventType, RewardedAd, RewardedAdEventType} from 'react-native-google-mobile-ads';
import {useAdsPrivacy} from './AdsPrivacy';
import {acquireFullscreenAd} from './FullscreenAds';
type Status = 'unavailable' | 'loading' | 'ready' | 'playing' | 'retry';

export type RewardedTelemetry = {
  requested?: (id: string) => void;
  opened?: (id: string) => void;
  skipped?: (id: string) => void;
  failed?: (id: string, shown: boolean) => void;
  paid?: (id: string, value: {value: number; currency: string; precision: number}) => void;
};

let nextAttempt = 0;

export function useRewardedAction(unit: string | undefined, enabled: boolean, grant: (shownAt: Date, id: string) => void, afterClose = false, telemetry?: RewardedTelemetry) {
  const canRequestAds = useAdsPrivacy(state => state.canRequestAds);
  const [status, setStatus] = useState<Status>('unavailable');
  const [retry, setRetry] = useState(0);
  const show = useRef<(() => void) | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {mounted.current = false;};
  }, []);
  useEffect(() => {
    if (!unit || !enabled || !canRequestAds) {
      setStatus('unavailable');
      return;
    }
    const id = `${Date.now()}-${++nextAttempt}`;
    let ad: RewardedAd;
    try {
      ad = RewardedAd.createForAdRequest(unit);
    } catch {
      setStatus('retry');
      return;
    }
    let shown = false;
    let closed = false;
    let earned = false;
    let detached = false;
    let cleanup: ReturnType<typeof setTimeout> | undefined;
    let shownAt: Date;
    let release: ReturnType<typeof acquireFullscreenAd> = null;

    function dispose() {
      if (cleanup) clearTimeout(cleanup);
      ad.removeAllListeners();
    }

    function fail() {
      if (closed) return;
      closed = true;
      telemetry?.failed?.(id, shown);
      release?.(false);
      if (!detached) {
        show.current = null;
        setStatus('retry');
      }
      dispose();
    }

    setStatus('loading');
    ad.addAdEventListener(RewardedAdEventType.LOADED, () => {
      if (detached || closed) return;
      setStatus('ready');
      show.current = () => {
        if (shown || detached || closed) return;
        release = acquireFullscreenAd(false);
        if (!release) return;
        shown = true;
        shownAt = new Date();
        telemetry?.requested?.(id);
        show.current = null;
        setStatus('playing');
        try {
          ad.show().catch(fail);
        } catch {
          fail();
        }
      };
    });
    ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
      if (shown && !earned) {
        earned = true;
        if (!afterClose || (closed && !detached && mounted.current)) grant(shownAt, id);
        if (closed) dispose();
      }
    });
    if (telemetry?.opened) ad.addAdEventListener(AdEventType.OPENED, () => telemetry.opened?.(id));
    if (telemetry?.paid) ad.addAdEventsListener(event => {
      if (event.type !== AdEventType.PAID) return;
      const payload: unknown = event.payload;
      if (!payload || typeof payload !== 'object') return;
      const {value, currency, precision} = payload as Record<string, unknown>;
      if (typeof value === 'number' && typeof currency === 'string' && typeof precision === 'number') {
        telemetry.paid?.(id, {value, currency, precision});
      }
    });
    ad.addAdEventListener(AdEventType.ERROR, fail);
    ad.addAdEventListener(AdEventType.CLOSED, () => {
      if (closed) return;
      closed = true;
      release?.(true);
      if (!detached && mounted.current) {
        show.current = null;
        if (earned) {
          if (afterClose) grant(shownAt, id);
          setRetry(value => value + 1);
        } else setStatus('retry');
      }
      if (earned) dispose();
      else {
        if (cleanup) clearTimeout(cleanup);
        cleanup = setTimeout(() => {
          if (!earned) telemetry?.skipped?.(id);
          dispose();
        }, 30_000);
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
      if (!shown || (closed && earned)) dispose();
    };
  }, [afterClose, canRequestAds, enabled, grant, retry, telemetry, unit]);
  const watch = useCallback(() => {
    if (status === 'retry') setRetry(value => value + 1);
    else show.current?.();
  }, [status]);
  return {status: canRequestAds && enabled ? status : 'unavailable' as const, watch};
}
