import React, {useEffect, useRef} from 'react';
import {Animated, Easing, Pressable, StyleSheet, Text, View} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {CITY_ASSET_COUNT} from './CityScene';
import {openCityTypography} from './typography';

const cover = require('../../assets/game/open-city/open_city_loading.jpg');

export type OpenCitySession = 'boot' | 'lobby' | 'loading' | 'playing';

type Props = {
  phase: Exclude<OpenCitySession, 'playing'>;
  assets: number;
  ready: boolean;
  failed: boolean;
  continuing: boolean;
  onLobbyReady: () => void;
  play: () => void;
  finish: () => void;
  retry: () => void;
  back: () => void;
};

export default function CityLoading({phase, assets, ready, failed, continuing, onLobbyReady, play, finish, retry, back}: Props) {
  const drift = useRef(new Animated.Value(0)).current;
  const intro = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const fraction = ready ? 1 : Math.min(0.92, 0.06 + assets / CITY_ASSET_COUNT * 0.86);
  const status = phase === 'boot' ? 'Opening Open City' : failed ? 'The city couldn’t load.' :
    ready ? 'Ready to explore' : assets >= CITY_ASSET_COUNT ? 'Starting the scene' :
      assets >= 3 ? 'Preparing cars and characters' : 'Loading streets and buildings';

  useEffect(() => {
    const entrance = Animated.parallel([
      Animated.timing(drift, {toValue: 1, duration: 12_000, easing: Easing.out(Easing.cubic), useNativeDriver: true}),
      Animated.timing(intro, {toValue: 1, duration: 530, easing: Easing.out(Easing.cubic), useNativeDriver: true}),
    ]);
    entrance.start();
    return () => entrance.stop();
  }, [drift, intro]);

  useEffect(() => {
    const fill = Animated.timing(progress, {toValue: fraction, duration: 250, useNativeDriver: true});
    fill.start();
    return () => fill.stop();
  }, [fraction, progress]);

  useEffect(() => {
    if (phase === 'loading' && ready && !failed) finish();
  }, [phase, ready, failed, finish]);

  return (
    <View style={styles.screen} accessibilityViewIsModal>
      <Animated.Image source={cover} onLoadEnd={onLobbyReady} resizeMode="cover" style={[styles.cover, {transform: [
        {scale: drift.interpolate({inputRange: [0, 1], outputRange: [1.035, 1.16]})},
        {translateX: drift.interpolate({inputRange: [0, 1], outputRange: [0, -12]})},
      ]}]} />
      <LinearGradient colors={['#081315', '#102125e8', '#182b3094', '#182b3021']}
        locations={[0, 0.35, 0.63, 1]} start={{x: 0, y: 0.5}} end={{x: 1, y: 0.5}}
        style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['#06121600', '#061216db']} locations={[0.49, 1]} style={StyleSheet.absoluteFill} />
      <Pressable style={styles.back} onPress={back} accessibilityRole="button" accessibilityLabel={phase === 'loading' ? 'Back to Open City lobby' : 'Back to Games'}>
        <Ionicons name="arrow-back" size={23} color="#eef8ec" />
      </Pressable>
      <Animated.View style={[styles.titleBlock, {
        opacity: intro, transform: [{translateY: intro.interpolate({inputRange: [0, 1], outputRange: [17, 0]})}],
      }]}>
        <Text style={styles.place}>THE WATERFRONT</Text>
        <Text accessibilityRole="header" style={[openCityTypography.title, styles.title]} adjustsFontSizeToFit numberOfLines={1}>Open City</Text>
        <View style={styles.divider} />
      </Animated.View>
      <View style={styles.footer}>
        {phase === 'lobby' ? (
          <Pressable style={styles.retry} onPress={play} accessibilityRole="button">
            <Ionicons name="play" size={17} color="#10231f" />
            <Text style={styles.retryLabel}>{continuing ? 'Continue' : 'Play'}</Text>
          </Pressable>
        ) : (
          <>
            <View style={styles.statusRow}>
              <Text style={styles.status} accessibilityLiveRegion="polite">{status}</Text>
              {phase === 'loading' && !failed && <Text style={styles.percent}>{Math.round(fraction * 100)}%</Text>}
            </View>
            {failed ? (
              <Pressable style={styles.retry} onPress={retry} accessibilityRole="button">
                <Ionicons name="refresh" size={17} color="#10231f" />
                <Text style={styles.retryLabel}>Try again</Text>
              </Pressable>
            ) : phase === 'loading' && (
              <View style={styles.track} accessibilityRole="progressbar"
                accessibilityLabel="Loading Open City" accessibilityValue={{min: 0, max: 100, now: Math.round(fraction * 100)}}>
                <Animated.View style={[styles.fill, {transform: [{scaleX: progress}]}]} />
              </View>
            )}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {...StyleSheet.absoluteFillObject, backgroundColor: '#132023', overflow: 'hidden'},
  cover: {...StyleSheet.absoluteFillObject, width: '100%', height: '100%'},
  back: {position: 'absolute', top: 15, left: 22, width: 44, height: 44, borderRadius: 14,
    backgroundColor: '#172a30d9', borderWidth: 1, borderColor: '#a8cabb46', alignItems: 'center', justifyContent: 'center'},
  titleBlock: {position: 'absolute', left: '7%', right: '20%', top: '33%'},
  place: {color: '#a5eacb', fontSize: 12, fontWeight: '800', letterSpacing: 3.5},
  title: {marginLeft: -3, fontSize: 68, letterSpacing: -2},
  divider: {width: 54, height: 3, marginTop: 5, borderRadius: 2, backgroundColor: '#96e6c6'},
  footer: {position: 'absolute', bottom: '9%', left: '7%', width: '46%', maxWidth: 380, gap: 8},
  statusRow: {flexDirection: 'row', justifyContent: 'space-between', gap: 8},
  status: {flexShrink: 1, color: '#e8f1e9', fontSize: 13, fontWeight: '600'},
  percent: {color: '#a5eacb', fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums']},
  track: {height: 4, borderRadius: 2, backgroundColor: '#a0d1c043', overflow: 'hidden'},
  fill: {height: '100%', width: '100%', transformOrigin: 'left center', backgroundColor: '#9af2c8'},
  retry: {alignSelf: 'flex-start', flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 44,
    paddingHorizontal: 13, borderRadius: 10, backgroundColor: '#a3e2c4'},
  retryLabel: {fontWeight: '800', color: '#10231f'},
});
