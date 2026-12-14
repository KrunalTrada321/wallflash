import { useRef, useState } from "react";
import { Alert, NativeModules, Platform } from "react-native";

export type WallpaperTarget = "home" | "lock" | "both";

type AndroidWallpaper = {
  setImageWallpaper(source: string, target: WallpaperTarget): Promise<void>;
  setVideoWallpaper(source: string): Promise<boolean>;
  pickVideoWallpaper(): Promise<boolean>;
};

export const wallpaper = Platform.OS === "android"
  ? NativeModules.WallFlashWallpaper as AndroidWallpaper | undefined
  : undefined;

export function useLiveWallpaper() {
  const busy = useRef(false);
  const [settingLiveWallpaper, setSettingLiveWallpaper] = useState(false);

  const setLiveWallpaper = async (source?: string) => {
    if (!wallpaper || busy.current) return;
    busy.current = true;
    setSettingLiveWallpaper(true);
    try {
      if (source) {
        await wallpaper.setVideoWallpaper(source);
      } else {
        await wallpaper.pickVideoWallpaper();
      }
    } catch (error) {
      Alert.alert(
        "Couldn’t set live wallpaper",
        error instanceof Error ? error.message : "Try another video file.",
      );
    } finally {
      busy.current = false;
      setSettingLiveWallpaper(false);
    }
  };

  return { settingLiveWallpaper, setLiveWallpaper };
}
