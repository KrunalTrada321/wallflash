import {useCallback, useEffect, useRef} from 'react';
import {useIsFocused} from '@react-navigation/native';
import {InterstitialAd, AdEventType} from 'react-native-google-mobile-ads';
import Orientation from 'react-native-orientation-locker';
import {useAdsPrivacy} from '../Utils/AdsPrivacy';
import {acquireFullscreenAd} from '../Utils/FullscreenAds';

const APP_UNIT_ID = 'ca-app-pub-7105708210867722/2085051949';

let lastShownAt = 0;
let transitions = 0;

export const checkIsPremiumUser = async (): Promise<boolean> => false;

interface InterstitialOptions {
  transitionInterval?: number;
  cooldownSeconds?: number;
  lockLandscapeOnDismiss?: boolean;
}

function useInterstitialAd({
  transitionInterval = 4,
  cooldownSeconds = 90,
  lockLandscapeOnDismiss = false,
}: InterstitialOptions = {}) {
  const focused = useIsFocused();
  const canRequestAds = useAdsPrivacy(state => state.canRequestAds);
  const enabled = focused && canRequestAds;
  const show = useRef<((onDismiss: () => void) => void) | null>(null);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let ad: InterstitialAd | null = null;
    let release: ReturnType<typeof acquireFullscreenAd> = null;
    let onDismiss: (() => void) | undefined;
    let active = true;

    function finish(shown: boolean) {
      release?.(shown);
      release = null;
      ad?.removeAllListeners();
      ad = null;
      const callback = onDismiss;
      onDismiss = undefined;
      if (active) {
        if (shown && lockLandscapeOnDismiss) {
          try {
            Orientation.lockToLandscape();
          } catch {
            // The result screen remains usable if orientation cannot be restored.
          }
        }
        callback?.();
        if (shown) {
          preload();
        }
      }
    }

    function preload() {
      if (ad || !useAdsPrivacy.getState().canRequestAds) {
        return;
      }
      try {
        ad = InterstitialAd.createForAdRequest(APP_UNIT_ID);
        ad.addAdEventListener(AdEventType.CLOSED, () => finish(true));
        ad.addAdEventListener(AdEventType.ERROR, () => finish(false));
        ad.load();
      } catch {
        finish(false);
      }
    }

    preload();
    show.current = callback => {
      if (!ad?.loaded) {
        preload();
        callback();
        return;
      }

      transitions += 1;
      const intervalMet = transitionInterval <= 1 || transitions >= transitionInterval;
      const cooldownMet = lastShownAt === 0 || Date.now() - lastShownAt >= cooldownSeconds * 1000;
      if (intervalMet && cooldownMet) {
        const acquired = acquireFullscreenAd(true);
        if (acquired) {
          release = acquired;
          onDismiss = callback;
          lastShownAt = Date.now();
          transitions = 0;
          try {
            ad.show().catch(() => finish(false));
          } catch {
            finish(false);
          }
          return;
        }
      }
      callback();
    };

    return () => {
      active = false;
      show.current = null;
      onDismiss?.();
      onDismiss = undefined;
      if (!release) {
        ad?.removeAllListeners();
      }
    };
  }, [enabled, cooldownSeconds, transitionInterval, lockLandscapeOnDismiss]);

  const showNaturalAd = useCallback((onDismiss: () => void) => {
    if (show.current) {
      show.current(onDismiss);
    } else {
      onDismiss();
    }
  }, []);

  return {showNaturalAd};
}

export function useGameInterstitialAd({
  transitionInterval = 4, cooldownSeconds = 90,
}: {transitionInterval?: number; cooldownSeconds?: number} = {}) {
  return useInterstitialAd({
    transitionInterval: Math.max(2, transitionInterval),
    cooldownSeconds,
    lockLandscapeOnDismiss: true,
  });
}

export function useCategoryInterstitialAd({
  transitionInterval = 1, cooldownSeconds = 45,
}: {transitionInterval?: number; cooldownSeconds?: number} = {}) {
  return useInterstitialAd({
    transitionInterval,
    cooldownSeconds,
    lockLandscapeOnDismiss: false,
  });
}

export function useWallpaperInterstitialAd({
  transitionInterval = 1, cooldownSeconds = 60,
}: {transitionInterval?: number; cooldownSeconds?: number} = {}) {
  return useInterstitialAd({
    transitionInterval,
    cooldownSeconds,
    lockLandscapeOnDismiss: false,
  });
}
