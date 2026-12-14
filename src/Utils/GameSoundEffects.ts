import { NativeModules, Platform, Vibration } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const { SoundModule } = NativeModules;
const SOUND_STORAGE_KEY = '@twinsconnect_sound_enabled';

class SoundEffectsService {
  private muted: boolean = false;
  private listeners: Set<(muted: boolean) => void> = new Set();
  private isInitialized: boolean = false;
  private lastHeadshotTime: number = 0;
  private lastStepTime = 0;
  private muteRevision = 0;

  constructor() {
    this.init();
  }

  public async init() {
    if (this.isInitialized) return;
    this.isInitialized = true;
    const revision = this.muteRevision;
    try {
      const stored = await AsyncStorage.getItem(SOUND_STORAGE_KEY);
      if (revision !== this.muteRevision) return;
      this.muted = stored === 'false';
      this.syncNativeMute();
      this.listeners.forEach(listener => listener(this.muted));
    } catch {
      // Keep the current preference if storage is unavailable.
    }
  }

  private syncNativeMute() {
    if (SoundModule?.setMuted) {
      try {
        SoundModule.setMuted(this.muted);
      } catch (err) {
        console.warn('[SoundEffects] syncNativeMute error:', err);
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public async setMuted(muted: boolean) {
    this.muteRevision++;
    this.muted = muted;
    this.syncNativeMute();
    if (muted) this.stopAll();
    this.listeners.forEach(listener => listener(muted));
    try {
      await AsyncStorage.setItem(SOUND_STORAGE_KEY, (!muted).toString());
    } catch (err) {
      console.warn('[SoundEffects] setMuted storage error:', err);
    }
  }

  public async toggleMute(): Promise<boolean> {
    const next = !this.muted;
    await this.setMuted(next);
    return next;
  }

  public subscribe(listener: (muted: boolean) => void): () => void {
    this.listeners.add(listener);
    listener(this.muted);
    return () => {
      this.listeners.delete(listener);
    };
  }

  // --- Sound Effects ---

  /**
   * Played when the player touches an endpoint or existing path to start drawing.
   */
  public playTap() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('tap', 1.0, 0.7);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate(10);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when the path moves into a new cell.
   * Pitch gently ascends with the step count to provide musical feedback!
   */
  public playStep(stepIndex: number = 0) {
    if (this.muted) return;
    const now = Date.now();
    if (now - this.lastStepTime < 55) return;
    this.lastStepTime = now;
    try {
      const notes = [1, 1.122, 1.26, 1.498, 1.682];
      const rate = notes[stepIndex % notes.length];
      if (SoundModule?.playSound) {
        SoundModule.playSound('step', rate, 0.48);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when the player draws / pulls back the bowstring to aim at zombies.
   * Produces an authentic wood creak & tight string stretch sensation!
   * Pitch and intensity scale dynamically with tension (0.1 to 1.0).
   */
  public playBowStretch(tension: number = 0.5) {
    if (this.muted) return;
    try {
      const clamped = Math.max(0.1, Math.min(1.0, tension));

      if (SoundModule?.playStretch) {
        SoundModule.playStretch(clamped, 0.85);
      } else if (SoundModule?.playSound) {
        // High-precision fallback: pitch ascends with tension
        const pitch = 0.68 + clamped * 0.95;
        const volume = 0.55 + clamped * 0.4;
        SoundModule.playSound('click', pitch, volume);
        if (clamped > 0.45) {
          SoundModule.playSound('cut', 0.5 + clamped * 0.35, volume * 0.35);
        }
      }

      if (Platform.OS === 'android') {
        Vibration.vibrate(Math.round(8 + clamped * 12));
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when throwing a bomb projectile with aerodynamic toss whoosh.
   */
  public playBombThrow() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('cut', 0.8, 0.9);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate(20);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Deep concussive bomb detonation blast with rumble vibration.
   */
  public playBombBlast() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('connect', 0.55, 1.0);
        SoundModule.playSound('premium', 0.65, 1.0);
        SoundModule.playSound('cut', 0.5, 0.85);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate([0, 60, 40, 110, 50, 180]);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when the player successfully connects two matching endpoints.
   */
  public playConnect() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('connect', 1.0, 1.0);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate(30);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when an existing line is severed/cut by overlapping.
   */
  public playCut() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('cut', 1.0, 0.6);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate(15);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when all endpoints are connected but the board still has unfilled spaces.
   */
  public playIncomplete() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('incomplete', 1.0, 0.8);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate([0, 30, 40, 30]);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when the level is completely filled and solved (Victory!).
   */
  public playWin() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('win', 1.0, 1.0);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate([0, 50, 60, 100]);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when the board is reset.
   */
  public playReset() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('reset', 1.0, 0.7);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate(15);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when clicking "Set Wallpaper" button or menu.
   */
  public playClick() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('click', 1.0, 0.8);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate(12);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when an image or video finishes downloading successfully.
   */
  public playDownloadSuccess() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('download', 1.0, 0.95);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate([0, 30, 40, 60]);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when wallpaper is applied/set successfully to homescreen, lockscreen, or both.
   */
  public playSetWallpaperSuccess() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('set_success', 1.0, 1.0);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate([0, 40, 50, 90]);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when user likes or favorites a wallpaper.
   */
  public playLike() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('like', 1.0, 0.9);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate(25);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when an enemy is defeated via headshot.
   * Plays bold man voice saying "Headshot" with heavy impact vibration.
   * Strictly debounced to only play once and never overlap or repeat twice.
   */
  public playHeadshotVoice() {
    if (this.muted) return;
    const now = Date.now();
    if (now - this.lastHeadshotTime < 950) {
      return;
    }
    this.lastHeadshotTime = now;

    try {
      if (SoundModule?.speak) {
        SoundModule.speak('Headshot');
      } else if (SoundModule?.playSound) {
        SoundModule.playSound('headshot', 1.0, 1.0);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate([0, 30, 25, 60]);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when premium is unlocked via IAP purchase or rewarded ad.
   */
  public playPremiumUnlocked() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('premium', 1.0, 1.0);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate([0, 50, 60, 120]);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when orbs merge in Celestial Fusion.
   * Dynamic pitch gives higher or lower cosmic resonance depending on the tier!
   */
  public playCelestialMerge(pitch: number = 1.0, hapticMs: number = 20) {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('connect', Math.max(0.5, Math.min(2.0, pitch)), 1.0);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate(Math.min(100, Math.max(10, hapticMs)));
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when an orb is released from the spawner.
   */
  public playCelestialDrop() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('tap', 1.2, 0.7);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate(12);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Played when a star is earned on level completion.
   */
  public playLevelStar(starIndex: number = 1) {
    if (this.muted) return;
    try {
      const pitch = 0.9 + starIndex * 0.2;
      if (SoundModule?.playSound) {
        SoundModule.playSound('step', pitch, 0.9);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate(25);
      }
    } catch (e) {
      // safe fallback
    }
  }

  /**
   * Grand crescendo for Supernova Tier 10 creation!
   */
  public playSupernovaExplosion() {
    if (this.muted) return;
    try {
      if (SoundModule?.playSound) {
        SoundModule.playSound('premium', 1.0, 1.0);
      }
      if (Platform.OS === 'android') {
        Vibration.vibrate([0, 50, 70, 120, 80, 200]);
      }
    } catch (e) {
      // safe fallback
    }
  }

  public stopAll() {
    try {
      if (SoundModule?.stopAll) {
        SoundModule.stopAll();
      }
    } catch (e) {
      // safe fallback
    }
  }
}

export const GameSound = new SoundEffectsService();
export default GameSound;
