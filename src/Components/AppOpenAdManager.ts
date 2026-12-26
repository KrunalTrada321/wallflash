import {AppState, type NativeEventSubscription} from 'react-native';
import {AppOpenAd, AdEventType} from 'react-native-google-mobile-ads';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {checkIsPremiumUser} from './Useinterstitialad';
import {navigationRef} from '../Navigation/NavigationService';
import {useAdsPrivacy} from '../Utils/AdsPrivacy';
import {acquireFullscreenAd} from '../Utils/FullscreenAds';

const APP_UNIT_ID = 'ca-app-pub-7105708210867722/7445538800';
const LAST_SHOWN_KEY = '@wallflash_last_app_open_ad_time';
const APP_OPEN_COOLDOWN_MS = 30 * 60 * 1000;
const AD_EXPIRY_MS = 3.9 * 60 * 60 * 1000;
const MIN_BACKGROUND_MS = 60_000;
const RESUME_TABS = new Set(['Games', 'Home', 'Trending', 'Premium', 'LiveWallpapers']);

class AppOpenAdService {
  private ad: AppOpenAd | null = null;
  private loadedAt = 0;
  private subscription: NativeEventSubscription | null = null;
  private release: ReturnType<typeof acquireFullscreenAd> = null;
  private gameActive = false;

  public setGameActive(active: boolean) {
    this.gameActive = active;
  }

  public init() {
    if (this.subscription) {
      return;
    }
    let backgroundAt: number | undefined;
    let backgroundRoute: string | undefined;
    this.subscription = AppState.addEventListener('change', state => {
      if (state === 'background') {
        backgroundAt = Date.now();
        backgroundRoute = navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined;
      }
      if (state === 'active') {
        const route = backgroundRoute;
        const awayLongEnough = backgroundAt !== undefined && Date.now() - backgroundAt >= MIN_BACKGROUND_MS;
        backgroundAt = undefined;
        backgroundRoute = undefined;
        if (awayLongEnough && route && RESUME_TABS.has(route)) {
          this.tryShowOnResume(route);
        }
        this.preload();
      }
    });
    this.preload();
  }

  private preload() {
    if (!this.subscription || !useAdsPrivacy.getState().canRequestAds || this.ad) {
      return;
    }
    try {
      const ad = AppOpenAd.createForAdRequest(APP_UNIT_ID);
      this.ad = ad;
      ad.addAdEventListener(AdEventType.LOADED, () => {
        this.loadedAt = Date.now();
      });
      ad.addAdEventListener(AdEventType.ERROR, () => {
        this.release?.(false);
        this.release = null;
        this.clearAd();
      });
      ad.addAdEventListener(AdEventType.CLOSED, () => {
        this.release?.(true);
        this.release = null;
        this.clearAd();
        AsyncStorage.setItem(LAST_SHOWN_KEY, String(Date.now())).catch(() => {});
        this.preload();
      });
      ad.load();
    } catch {
      this.clearAd();
    }
  }

  private async tryShowOnResume(route: string) {
    const ad = this.ad;
    if (!ad || !this.loadedAt || this.release) {
      return;
    }
    if (Date.now() - this.loadedAt >= AD_EXPIRY_MS) {
      this.clearAd();
      this.preload();
      return;
    }
    try {
      const lastShown = Number(await AsyncStorage.getItem(LAST_SHOWN_KEY));
      if (
        Date.now() - lastShown < APP_OPEN_COOLDOWN_MS ||
        await checkIsPremiumUser() ||
        !this.subscription || this.ad !== ad || !navigationRef.isReady() ||
        navigationRef.getCurrentRoute()?.name !== route ||
        this.gameActive
      ) {
        return;
      }
      this.release = acquireFullscreenAd(true);
      if (this.release) {
        await ad.show();
      }
    } catch {
      if (this.ad === ad && this.release) {
        this.release(false);
        this.release = null;
        this.clearAd();
      }
    }
  }

  private clearAd() {
    this.ad?.removeAllListeners();
    this.ad = null;
    this.loadedAt = 0;
  }

  public destroy() {
    this.subscription?.remove();
    this.subscription = null;
    this.release?.(false);
    this.release = null;
    this.clearAd();
  }
}

export const AppOpenAdManager = new AppOpenAdService();
export default AppOpenAdManager;
