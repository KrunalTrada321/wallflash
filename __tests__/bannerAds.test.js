import React from 'react';
import {act, create} from 'react-test-renderer';
import ShortBanner from '../src/Components/ShortBanner';
import SqareAd from '../src/Components/SqareAd';
import {useAdsPrivacy} from '../src/Utils/AdsPrivacy';

jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('../src/Components/Useinterstitialad', () => ({
  checkIsPremiumUser: async () => false,
}));
jest.mock('react-native-google-mobile-ads', () => ({
  BannerAd: props => require('react').createElement('BannerAd', props),
  BannerAdSize: {ANCHORED_ADAPTIVE_BANNER: 'adaptive', MEDIUM_RECTANGLE: 'rectangle'},
  TestIds: {ADAPTIVE_BANNER: 'demo-adaptive', BANNER: 'demo-rectangle'},
}));

test('debug banners use the release ad units as soon as consent allows requests', async () => {
  useAdsPrivacy.setState({canRequestAds: false});
  let screen;
  try {
    await act(async () => {
      screen = create(<><ShortBanner /><SqareAd /></>);
    });
    expect(screen.root.findAllByType('BannerAd')).toHaveLength(0);
    act(() => useAdsPrivacy.setState({canRequestAds: true}));
    expect(screen.root.findAllByType('BannerAd').map(ad => [ad.props.size, ad.props.unitId])).toEqual([
      ['adaptive', 'ca-app-pub-7105708210867722/8113315734'],
      ['rectangle', 'ca-app-pub-7105708210867722/8647662693'],
    ]);
  } finally {
    act(() => screen?.unmount());
    useAdsPrivacy.setState({canRequestAds: false});
  }
});
