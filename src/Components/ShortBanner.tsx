// components/AdmobBanner.tsx
import React from 'react';
import {View, StyleSheet} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {BannerAd, BannerAdSize} from 'react-native-google-mobile-ads';
import {useAdsPrivacy} from '../Utils/AdsPrivacy';

const APP_UNIT_ID = 'ca-app-pub-7105708210867722/8113315734';

const ShortBanner = () => {
  const focused = useIsFocused();
  const canRequestAds = useAdsPrivacy(state => state.canRequestAds);
  if (!focused || !canRequestAds) {
    return null;
  }

  return (
    <View style={styles.slot}>
      <BannerAd
        unitId={APP_UNIT_ID}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  slot: {alignSelf: 'center', marginVertical: 16},
});

export default ShortBanner;
