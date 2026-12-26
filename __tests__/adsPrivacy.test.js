import {Platform} from 'react-native';
import {AdsConsent} from 'react-native-google-mobile-ads';
import {refreshAdsConsent, showAdsPrivacyOptions, useAdsPrivacy} from '../src/Utils/AdsPrivacy';

const mockInitialize = jest.fn(async () => []);

jest.mock('react-native-google-mobile-ads', () => ({
  __esModule: true,
  default: () => ({initialize: mockInitialize}),
  AdsConsent: {gatherConsent: jest.fn(), showPrivacyOptionsForm: jest.fn()},
  AdsConsentPrivacyOptionsRequirementStatus: {REQUIRED: 'REQUIRED'},
}));

test('initializes only when UMP allows requests and suspends ads while privacy choices change', async () => {
  const originalPlatform = Platform.OS;
  Platform.OS = 'android';
  try {
    const denied = {canRequestAds: false, privacyOptionsRequirementStatus: 'REQUIRED'};
    const allowed = {...denied, canRequestAds: true};
    let finishOptions;
    AdsConsent.gatherConsent.mockRejectedValueOnce(new Error('UMP unavailable'))
      .mockResolvedValueOnce(denied)
      .mockResolvedValueOnce(allowed);
    AdsConsent.showPrivacyOptionsForm.mockImplementationOnce(
      () => new Promise(resolve => {finishOptions = resolve;}),
    ).mockResolvedValueOnce(allowed);

    await refreshAdsConsent();
    expect(useAdsPrivacy.getState()).toMatchObject({canRequestAds: false, error: true, updating: false});
    await refreshAdsConsent();
    expect(useAdsPrivacy.getState()).toMatchObject({canRequestAds: false, privacyOptionsRequired: true});
    expect(mockInitialize).not.toHaveBeenCalled();
    await refreshAdsConsent();
    expect(mockInitialize).toHaveBeenCalledTimes(1);
    expect(useAdsPrivacy.getState().canRequestAds).toBe(true);

    const options = showAdsPrivacyOptions();
    expect(useAdsPrivacy.getState()).toMatchObject({canRequestAds: false, updating: true});
    finishOptions(denied);
    await options;
    expect(useAdsPrivacy.getState()).toMatchObject({canRequestAds: false, updating: false});
    await showAdsPrivacyOptions();
    expect(mockInitialize).toHaveBeenCalledTimes(1);
    expect(useAdsPrivacy.getState().canRequestAds).toBe(true);
  } finally {
    Platform.OS = originalPlatform;
  }
});
