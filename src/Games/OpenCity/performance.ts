import {useEffect} from 'react';
import {NativeModules, Platform} from 'react-native';

const performance = NativeModules.OpenCityPerformance as {
  setEnabled(enabled: boolean): void;
} | undefined;

export function useCityPerformance(enabled: boolean) {
  useEffect(() => {
    if (Platform.OS !== 'android' || !performance) return;
    performance.setEnabled(enabled);
    return () => performance.setEnabled(false);
  }, [enabled]);
}
