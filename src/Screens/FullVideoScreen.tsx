import {WallpaperImage, WallpaperSkeleton} from '../Components/WallpaperImage';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator, Alert, AppState, PermissionsAndroid, Platform, Pressable, StyleSheet, Text, View,
} from 'react-native';
import {useIsFocused, useNavigation, useRoute, type RouteProp} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Video, {ViewType} from 'react-native-video';
import Ionicons from 'react-native-vector-icons/Ionicons';
import LinearGradient from 'react-native-linear-gradient';
import {scale} from 'react-native-size-matters';
import RNFetchBlob from 'react-native-blob-util';
import {CameraRoll} from '@react-native-camera-roll/camera-roll';
import FlashMessage, {showMessage} from 'react-native-flash-message';
import type {LiveWallpaper} from '../API/ApiHelper';
import {colors} from '../Styling/colors';
import GameSound from '../Utils/GameSoundEffects';
import {useLiveWallpaper, wallpaper} from '../Utils/Wallpaper';

type VideoRoute = RouteProp<{
  Detail: {liveWallpaper?: LiveWallpaper; videoUrl?: string; videos?: string[]};
}, 'Detail'>;

const PLAYBACK_BUFFER = {cacheSizeMB: 32};
const VIDEO_EXTENSIONS: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/3gpp': '3gp',
  'video/x-matroska': 'mkv',
};

function downloadExtension(url: string, contentType: string) {
  return VIDEO_EXTENSIONS[contentType]
    ?? /\.(mp4|mov|m4v|webm|3gp|mkv)$/i.exec(url.split(/[?#]/, 1)[0])?.[1].toLowerCase()
    ?? 'mp4';
}

export default function FullVideoScreen() {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const {liveWallpaper, videoUrl, videos = []} = useRoute<VideoRoute>().params ?? {};
  const [currentIndex, setCurrentIndex] = useState(() => Math.max(0, videos.indexOf(videoUrl ?? '')));
  const currentVideo = liveWallpaper?.videoUrl ?? videos[currentIndex] ?? videoUrl;
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [wallpaperApplied, setWallpaperApplied] = useState(false);
  const [appState, setAppState] = useState(AppState.currentState);
  const previewMessage = useRef<FlashMessage>(null);
  const downloadInFlight = useRef(false);
  const {settingLiveWallpaper, setLiveWallpaper} = useLiveWallpaper();
  const source = useMemo(() => ({uri: currentVideo, bufferConfig: PLAYBACK_BUFFER}), [currentVideo]);
  const canBrowse = !liveWallpaper && videos.length > 1;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', setAppState);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!wallpaperApplied || !focused || appState !== 'active') {
      return;
    }
    previewMessage.current?.showMessage({
      message: 'Success',
      description: 'Wallpaper set successfully!',
      type: 'success',
      style: {borderRadius: 15, marginTop: scale(40), marginHorizontal: scale(20)},
    });
    GameSound.playSetWallpaperSuccess();
    setWallpaperApplied(false);
  }, [appState, focused, wallpaperApplied]);

  const changeVideo = (index: number) => {
    setReady(false);
    setBuffering(false);
    setFailed(false);
    setCurrentIndex(index);
  };

  const apply = async () => {
    if (!currentVideo || downloadInFlight.current) {
      return;
    }
    if (await setLiveWallpaper(currentVideo)) {
      setWallpaperApplied(true);
    }
  };

  const download = async () => {
    if (!currentVideo || downloadInFlight.current || settingLiveWallpaper) {
      return;
    }
    downloadInFlight.current = true;
    setDownloading(true);
    setProgress(null);
    const {fs} = RNFetchBlob;
    const basePath = `${fs.dirs.CacheDir}/WallFlash_${Date.now()}`;
    let temporaryPath = `${basePath}.download`;
    try {
      if (Platform.OS === 'android' && Platform.Version < 29) {
        const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE);
        if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
          Alert.alert('Storage permission needed', 'Allow storage access to save the video to your gallery.');
          return;
        }
      }

      const task = RNFetchBlob.config({path: temporaryPath, timeout: 60000}).fetch('GET', currentVideo);
      task.progress({interval: 300}, (received, total) => {
        const length = Number(total);
        if (length > 0) {
          setProgress(Math.min(100, Math.floor(Number(received) / length * 100)));
        }
      });
      const response = await task;
      const {status, headers} = response.info();
      const contentType = String(Object.entries(headers).find(([key]) => key.toLowerCase() === 'content-type')?.[1] ?? '')
        .split(';', 1)[0].trim().toLowerCase();
      if (status < 200 || status >= 300 || /^(image\/|text\/|application\/json)/.test(contentType)) {
        throw new Error('The video file could not be downloaded.');
      }
      const galleryPath = `${basePath}.${downloadExtension(currentVideo, contentType)}`;
      await fs.mv(temporaryPath, galleryPath);
      temporaryPath = galleryPath;
      await CameraRoll.save(`file://${galleryPath}`, Platform.OS === 'android'
        ? {type: 'video', album: 'WallFlash'} : {type: 'video'});
      GameSound.playDownloadSuccess();
      showMessage({message: 'Video saved to your gallery', type: 'success'});
    } catch {
      showMessage({message: 'Couldn’t download the video', description: 'Please try again.', type: 'danger'});
    } finally {
      await fs.unlink(temporaryPath).catch(() => {});
      downloadInFlight.current = false;
      setDownloading(false);
    }
  };

  return (
    <View style={styles.screen}>
      {currentVideo && (
        <Video
          key={`${currentVideo}:${attempt}`}
          source={source}
          style={StyleSheet.absoluteFill}
          viewType={ViewType.TEXTURE}
          resizeMode="cover"
          repeat
          muted={Boolean(liveWallpaper)}
          paused={paused || !focused || settingLiveWallpaper}
          onReadyForDisplay={() => setReady(true)}
          onBuffer={({isBuffering}) => setBuffering(isBuffering)}
          onError={() => setFailed(true)}
        />
      )}
      {!ready && !failed && currentVideo && (liveWallpaper?.thumbnailUrl ? (
        <WallpaperImage uri={liveWallpaper.thumbnailUrl} style={StyleSheet.absoluteFillObject} />
      ) : (
        <WallpaperSkeleton style={StyleSheet.absoluteFillObject} />
      ))}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={paused ? 'Play video' : 'Pause video'}
        disabled={!ready || failed}
        onPress={() => setPaused(value => !value)}
        style={[StyleSheet.absoluteFill, styles.center]}>
        {currentVideo && ready && !failed && buffering && !paused &&
          <ActivityIndicator size="large" color={colors.flashColor} />}
        {paused && ready && !failed && <Ionicons name="play-circle" size={68} color={colors.white} />}
      </Pressable>

      {(failed || !currentVideo) && (
        <View style={styles.error}>
          <Text style={styles.errorText}>Video preview unavailable</Text>
          {currentVideo && (
            <Pressable accessibilityRole="button" onPress={() => {
              setReady(false);
              setBuffering(false);
              setFailed(false);
              setAttempt(value => value + 1);
            }}>
              <Text style={styles.retry}>Try again</Text>
            </Pressable>
          )}
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={() => navigation.goBack()}
        style={[styles.back, {top: insets.top + 12}]}>
        <Ionicons name="chevron-back" size={24} color={colors.white} />
      </Pressable>

      {currentVideo && (
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.85)']}
          style={[styles.controls, {paddingBottom: insets.bottom + 16}]}>
          {liveWallpaper?.title && <Text numberOfLines={2} style={styles.title}>{liveWallpaper.title}</Text>}
          {canBrowse && (
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" accessibilityLabel="Previous video" disabled={currentIndex === 0}
                onPress={() => changeVideo(currentIndex - 1)} style={styles.iconButton}>
                <Ionicons name="chevron-back" size={22} color={currentIndex === 0 ? colors.gray : colors.white} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Next video" disabled={currentIndex >= videos.length - 1}
                onPress={() => changeVideo(currentIndex + 1)} style={styles.iconButton}>
                <Ionicons name="chevron-forward" size={22} color={currentIndex >= videos.length - 1 ? colors.gray : colors.white} />
              </Pressable>
            </View>
          )}
          <View style={styles.actions}>
            {wallpaper && (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{busy: settingLiveWallpaper}}
                disabled={settingLiveWallpaper || downloading}
                onPress={apply}
                style={({pressed}) => [styles.action, styles.apply, (pressed || downloading) && styles.dimmed]}>
                {settingLiveWallpaper ? <ActivityIndicator size="small" color={colors.primary} /> :
                  <Ionicons name="phone-portrait-outline" size={19} color={colors.primary} />}
                <Text style={styles.applyLabel}>{settingLiveWallpaper ? 'Preparing…' : 'Set Live Wallpaper'}</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Download video"
              accessibilityState={{busy: downloading}}
              disabled={downloading || settingLiveWallpaper}
              onPress={download}
              style={({pressed}) => [styles.action, styles.download, (pressed || settingLiveWallpaper) && styles.dimmed]}>
              {downloading ? <ActivityIndicator size="small" color={colors.white} /> :
                <Ionicons name="download-outline" size={21} color={colors.white} />}
              <Text style={styles.downloadLabel}>{downloading
                ? progress === null ? 'Saving…' : `${progress}%`
                : 'Download'}</Text>
            </Pressable>
          </View>
        </LinearGradient>
      )}
      <FlashMessage ref={previewMessage} position="top" canRegisterAsDefault={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: colors.black, alignItems: 'center', justifyContent: 'center'},
  center: {alignItems: 'center', justifyContent: 'center'},
  back: {
    position: 'absolute', left: 16, width: 44, height: 44, borderRadius: 22,
    backgroundColor: colors.black_transparant, justifyContent: 'center', alignItems: 'center',
  },
  error: {
    maxWidth: '85%', alignItems: 'center', backgroundColor: colors.black_transparant,
    padding: 16, borderRadius: 14,
  },
  errorText: {color: colors.white, fontSize: 16, fontWeight: '700', textAlign: 'center'},
  retry: {color: colors.flashColor, fontWeight: '700', padding: 10},
  controls: {position: 'absolute', bottom: 0, width: '100%', paddingTop: 38, paddingHorizontal: 14},
  title: {
    color: colors.white, fontSize: 21, fontWeight: '800', textAlign: 'center',
    marginBottom: 12,
  },
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center'},
  action: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    paddingHorizontal: 13, paddingVertical: 13, minHeight: 48, borderRadius: 23,
  },
  apply: {backgroundColor: colors.flashColor},
  applyLabel: {color: colors.primary, fontWeight: '800'},
  download: {backgroundColor: 'rgba(32,34,43,0.95)', borderColor: '#555766', borderWidth: 1},
  downloadLabel: {color: colors.white, fontWeight: '700'},
  dimmed: {opacity: 0.6},
  iconButton: {padding: 8},
});
