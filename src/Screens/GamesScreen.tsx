import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ImageBackground,
  Platform,
  ScrollView,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { scale } from 'react-native-size-matters';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { colors } from '../Styling/colors';
import ShortBanner from '../Components/ShortBanner';
import LinearGradient from 'react-native-linear-gradient';
import { LEVEL_PROGRESS_KEY, readLevel, TOTAL_LEVELS } from '../Games/TwinsConnect/puzzle';
import {openCityTypography} from '../Games/OpenCity/typography';

export default function GamesScreen() {
  const navigation = useNavigation<any>();

  const [twinsCompleted, setTwinsCompleted] = useState(0);

  useFocusEffect(
    React.useCallback(() => {
      let focused = true;
      AsyncStorage.getItem(LEVEL_PROGRESS_KEY)
        .then(value => { if (focused) setTwinsCompleted(readLevel(value, TOTAL_LEVELS)); })
        .catch(error => console.warn('Could not load Twins Connect card progress', error));
      return () => { focused = false; };
    }, [])
  );

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {Platform.OS === 'android' && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Open Escape to Jungle levels"
            activeOpacity={0.9}
            style={styles.cardContainer}
            onPress={() => navigation.navigate('EscapeToJungleGame')}>
            <ImageBackground
              source={require('../assets/game/escape-to-jungle/cover.jpg')}
              style={[styles.imageBg, styles.jungleImage]}
              imageStyle={{borderRadius: scale(20)}}>
              <LinearGradient colors={['#0c2314ea', '#163a23aa', '#1f42200c']} start={{x: 0, y: 0.65}}
                end={{x: 1, y: 0.35}} style={styles.cityGradient}>
                <View style={styles.cityCopy}>
                  <Text style={styles.jungleTitle} adjustsFontSizeToFit numberOfLines={1}>Escape to Jungle</Text>
                  <Text style={styles.jungleSubtitle}>Solve the flooded gate</Text>
                </View>
                <View style={[styles.cityPlay, styles.junglePlay]}>
                  <Ionicons name="play" size={scale(17)} color="#192c1b" />
                </View>
              </LinearGradient>
            </ImageBackground>
          </TouchableOpacity>
        )}
        {Platform.OS === 'android' && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Play Open City"
            activeOpacity={0.9}
            style={styles.cardContainer}
            onPress={() => navigation.navigate('OpenCityGame')}>
            <ImageBackground
              source={require('../assets/game/open-city/open_city_loading.jpg')}
              style={styles.imageBg}
              imageStyle={{borderRadius: scale(20)}}>
              <LinearGradient
                colors={['#101f22ed', '#101f22aa', '#101f220d']}
                locations={[0, 0.5, 1]}
                start={{x: 0, y: 0.5}}
                end={{x: 1, y: 0.5}}
                style={styles.cityGradient}>
                <View style={styles.cityCopy}>
                  <Text style={[openCityTypography.title, styles.cityTitle]} adjustsFontSizeToFit numberOfLines={1}>Open City</Text>
                  <Text style={[openCityTypography.title, styles.citySubtitle]}>Explore the waterfront</Text>
                </View>
                <View style={styles.cityPlay}>
                  <Ionicons name="play" size={scale(17)} color="#162a2a" />
                </View>
              </LinearGradient>
            </ImageBackground>
          </TouchableOpacity>
        )}

        {/* --- Game 1: Twins Connect --- */}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Play Twins Connect, ${twinsCompleted} of ${TOTAL_LEVELS} levels completed`}
          activeOpacity={0.9}
          style={styles.cardContainer}
          onPress={() => navigation.navigate('TwinsConnect')}
        >
          <ImageBackground
            source={require('../assets/game/twins_connect_banner.jpg')}
            style={[styles.imageBg, styles.twinsImage]}
            imageStyle={{ borderRadius: scale(20) }}
          >
            <LinearGradient
              colors={['transparent', '#21102BC4', '#1A1023']}
              locations={[0.18, 0.69, 1]}
              style={styles.twinsGradient}
            >
              <View style={styles.twinsHeading}>
                <View style={styles.twinsCopy}>
                  <Text style={styles.gameTitle}>Twins Connect</Text>
                  <Text style={styles.twinsSubtitle}>Connect pairs and fill the board</Text>
                </View>
                <View style={styles.twinsPlay}>
                  <Ionicons name="play" size={scale(17)} color="#183631" />
                </View>
              </View>
              <View style={styles.progressRow}>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${twinsCompleted / TOTAL_LEVELS * 100}%` }]} />
                </View>
                <Text style={styles.levelText}>{twinsCompleted}/{TOTAL_LEVELS} complete</Text>
              </View>
            </LinearGradient>
          </ImageBackground>
        </TouchableOpacity>

        <View style={{ alignItems: 'center', marginTop: scale(15) }}>
          <ShortBanner />
        </View>

        <View style={styles.comingSoonContainer}>
          <Text style={styles.comingSoonText}>More games coming soon...</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    padding: scale(10),
    paddingBottom: scale(30),
  },
  spyCard: {
    width: '100%',
    height: '100%',
    borderRadius: scale(20),
    justifyContent: 'space-between',
    padding: scale(14),
    borderWidth: 1.5,
    borderColor: 'rgba(56, 189, 248, 0.45)',
  },
  spyTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  spyBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(6),
  },
  newBadge: {
    backgroundColor: 'rgba(239, 68, 68, 0.25)',
    borderWidth: 1,
    borderColor: '#EF4444',
    paddingHorizontal: scale(10),
    paddingVertical: scale(3),
    borderRadius: scale(12),
  },
  newBadgeText: {
    color: '#FCA5A5',
    fontSize: scale(10),
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  spyMissionBadge: {
    backgroundColor: 'rgba(56, 189, 248, 0.25)',
    borderWidth: 1,
    borderColor: '#38BDF8',
    paddingHorizontal: scale(10),
    paddingVertical: scale(3),
    borderRadius: scale(12),
  },
  spyMissionBadgeText: {
    color: '#7DD3FC',
    fontSize: scale(10),
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  spyReticleIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(4),
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
    paddingHorizontal: scale(8),
    paddingVertical: scale(2),
    borderRadius: scale(10),
  },
  spyReticleText: {
    color: '#F87171',
    fontSize: scale(10),
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  spyStarsRow: {
    marginTop: scale(5),
  },
  spyStarsText: {
    color: '#FACC15',
    fontSize: scale(11),
    fontWeight: '700',
  },
  cardContainer: {
    width: '100%',
    height: scale(200),
    borderRadius: scale(20),
    marginVertical: scale(6),
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
  },
  imageBg: {
    width: '100%',
    height: '100%',
    justifyContent: 'flex-end',
  },
  jungleImage: {borderRadius: scale(20), backgroundColor: '#1d3a28'},
  jungleTitle: {color: '#fff1d2', fontSize: scale(33), fontWeight: '900', letterSpacing: -1},
  jungleSubtitle: {color: '#e4efc9', fontSize: scale(13), fontWeight: '700', marginTop: scale(3)},
  junglePlay: {backgroundColor: '#fbc778'},
  twinsImage: {
    borderRadius: scale(20),
    backgroundColor: '#281637',
  },
  twinsGradient: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: scale(16),
    paddingBottom: scale(14),
    borderRadius: scale(20),
  },
  twinsHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(10),
    marginBottom: scale(10),
  },
  twinsCopy: { flex: 1 },
  twinsSubtitle: {
    fontSize: scale(11.5),
    fontWeight: '600',
    color: '#E5D5EF',
  },
  twinsPlay: {
    width: scale(42),
    height: scale(42),
    borderRadius: scale(15),
    backgroundColor: '#82ECCF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cityGradient: {
    flex: 1,
    justifyContent: 'center',
    borderRadius: scale(20),
  },
  cityPlay: {
    position: 'absolute',
    right: scale(16),
    bottom: scale(15),
    width: scale(42),
    height: scale(42),
    borderRadius: scale(21),
    backgroundColor: '#a3e2c4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cityCopy: {
    width: '56%',
    paddingHorizontal: scale(8),
  },
  cityTitle: {
    fontSize: scale(38),
    letterSpacing: scale(-1.1),
    textAlign: 'center',
  },
  citySubtitle: {
    fontSize: scale(12),
    fontWeight: '700',
    textAlign: 'center',
    marginTop: scale(2),
  },
  gameTitle: {
    color: '#FFF',
    fontSize: scale(20),
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
    marginBottom: scale(3),
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressTrack: {
    flex: 1,
    height: scale(5),
    backgroundColor: '#FFFFFF32',
    borderRadius: scale(4),
    marginRight: scale(15),
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#82ECCF',
    borderRadius: scale(4),
  },
  levelText: {
    color: '#FFF',
    fontSize: scale(11),
    fontWeight: 'bold',
  },
  comingSoonContainer: {
    marginTop: scale(25),
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: scale(20),
  },
  comingSoonText: {
    color: '#666666',
    fontSize: scale(12),
    fontWeight: '600',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
});
