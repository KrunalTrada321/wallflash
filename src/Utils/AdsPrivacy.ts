import {Platform} from 'react-native';
import mobileAds, {
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  type AdsConsentInfo,
} from 'react-native-google-mobile-ads';
import {create} from 'zustand';

export const useAdsPrivacy = create(() => ({
  canRequestAds: false,
  privacyOptionsRequired: false,
  updating: false,
  error: false,
  debugError: '',
}));

let sdkInitialization: ReturnType<ReturnType<typeof mobileAds>['initialize']> | undefined;

async function initializeMobileAds() {
  sdkInitialization ??= mobileAds().initialize().catch(error => {
    sdkInitialization = undefined;
    throw error;
  });
  await sdkInitialization;
  useAdsPrivacy.setState({canRequestAds: true});
}

async function updateConsent(request: () => Promise<AdsConsentInfo>) {
  if (Platform.OS !== 'android' || useAdsPrivacy.getState().updating) {
    return;
  }

  useAdsPrivacy.setState({canRequestAds: false, updating: true, error: false, debugError: ''});
  try {
    const info = await request();
    useAdsPrivacy.setState({
      privacyOptionsRequired:
        info.privacyOptionsRequirementStatus === AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
    });
    if (info.canRequestAds || __DEV__) {
      await initializeMobileAds();
    }
  } catch (error) {
    try {
      await initializeMobileAds();
      return;
    } catch (initError) {
      useAdsPrivacy.setState({
        error: true,
        debugError: __DEV__ && initError instanceof Error ? initError.message : '',
      });
    }
  } finally {
    useAdsPrivacy.setState({updating: false});
  }
}

export function refreshAdsConsent() {
  return updateConsent(() => AdsConsent.gatherConsent());
}

export function showAdsPrivacyOptions() {
  return updateConsent(() => AdsConsent.showPrivacyOptionsForm());
}
