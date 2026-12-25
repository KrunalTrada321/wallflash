import { useCallback, useRef, useState } from "react";
import { Alert, NativeModules, Platform } from "react-native";

export type WallpaperTarget = "home" | "lock" | "both";

type AndroidWallpaper = {
  setImageWallpaper(source: string, target: WallpaperTarget): Promise<void>;
  prepareParallaxImage(source: string): Promise<string>;
  setParallaxWallpaper(path: string): Promise<boolean>;
  setVideoWallpaper(source: string): Promise<boolean>;
  pickVideoWallpaper(): Promise<boolean>;
};

export const wallpaper = Platform.OS === "android"
  ? NativeModules.WallFlashWallpaper as AndroidWallpaper | undefined
  : undefined;

export function useLiveWallpaper() {
  const busy = useRef(false);
  const [settingLiveWallpaper, setSettingLiveWallpaper] = useState(false);

  const setLiveWallpaper = useCallback(async (source?: string) => {
    if (!wallpaper || busy.current) return false;
    busy.current = true;
    setSettingLiveWallpaper(true);
    try {
      return await (source ? wallpaper.setVideoWallpaper(source) : wallpaper.pickVideoWallpaper());
    } catch (error) {
      Alert.alert(
        "Couldn’t set live wallpaper",
        error instanceof Error ? error.message : "Try another video file.",
      );
      return false;
    } finally {
      busy.current = false;
      setSettingLiveWallpaper(false);
    }
  }, []);

  return { settingLiveWallpaper, setLiveWallpaper };
}
