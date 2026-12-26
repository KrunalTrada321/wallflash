import {AppState} from 'react-native';
import {useAdsPrivacy} from './AdsPrivacy';

let showing = false;
let lastDismissedAt = -Infinity;

// Ads that appear at transitions leave a gap after any full-screen ad.
const AUTOMATIC_AD_GAP_MS = 60_000;

export function acquireFullscreenAd(automatic: boolean) {
  if (
    showing || AppState.currentState !== 'active' || !useAdsPrivacy.getState().canRequestAds ||
    (automatic && Date.now() - lastDismissedAt < AUTOMATIC_AD_GAP_MS)
  ) {
    return null;
  }

  showing = true;
  let released = false;
  return (shown: boolean) => {
    if (released) {
      return;
    }
    released = true;
    showing = false;
    if (shown) {
      lastDismissedAt = Date.now();
    }
  };
}
