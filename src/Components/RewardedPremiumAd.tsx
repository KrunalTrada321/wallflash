import {useCallback} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {Alert} from 'react-native';
import {useRewardedAction} from '../Utils/useRewardedAction';

const AD_UNIT_ID = 'ca-app-pub-7105708210867722/6181117151';
export const TEMP_PREMIUM_KEY = 'TEMP_PREMIUM_EXPIRY';
const TEMP_PREMIUM_DURATION = 30 * 60 * 1000;

export function useRewardedPremiumAd(enabled: boolean, onUnlocked: () => void) {
  const grant = useCallback(async () => {
    try {
      await AsyncStorage.setItem(TEMP_PREMIUM_KEY, String(Date.now() + TEMP_PREMIUM_DURATION));
    } catch {
      Alert.alert('Couldn’t save access', 'Please reopen WallFlash and try again.');
      return;
    }
    onUnlocked();
  }, [onUnlocked]);

  return useRewardedAction(AD_UNIT_ID, enabled, grant);
}

export async function checkTempPremiumStatus() {
  const expiry = await AsyncStorage.getItem(TEMP_PREMIUM_KEY);
  return expiry !== null && Number(expiry) > Date.now();
}
