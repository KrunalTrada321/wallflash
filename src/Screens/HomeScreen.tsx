import React, {memo, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import {WallpaperImage, WallpaperSkeletonGrid} from '../Components/WallpaperImage';
import {useNavigation} from '@react-navigation/native';
import {fetchPremiumWallpaperPage, type PremiumWallpaperCursors} from '../API/ApiHelper';
import SqareAd from '../Components/SqareAd';
import {checkIsPremiumUser} from '../Components/Useinterstitialad';
import {colors} from '../Styling/colors';
import LottieView from 'lottie-react-native';
import {scale} from 'react-native-size-matters';

const COLUMNS = 3;
const PADDING = 8;
const GAP = 6;
const CHUNK = 15;

const WallpaperGroup = memo(({
  group,
  groupIndex,
  cardWidth,
  isPremium,
  onOpen,
}: {
  group: string[];
  groupIndex: number;
  cardWidth: number;
  isPremium: boolean;
  onOpen: (imageUri: string, initialIndex: number) => void;
}) => (
  <View>
    <View style={styles.gridRow}>
      {group.map((item, i) => {
        const globalIndex = groupIndex * CHUNK + i;
        return (
          <Pressable
            key={`${item}-${globalIndex}`}
            accessibilityRole="button"
            accessibilityLabel={`Open Premium wallpaper ${globalIndex + 1}`}
            onPress={() => onOpen(item, globalIndex)}
            style={({pressed}) => [
              styles.card, {width: cardWidth}, pressed && styles.pressed,
            ]}>
            <WallpaperImage uri={item} style={styles.image} thumbnail />
          </Pressable>
        );
      })}
    </View>
    {!isPremium && group.length >= CHUNK && (
      <View style={styles.adWrapper}>
        <SqareAd />
      </View>
    )}
  </View>
));

export default function HomeScreen() {
  const navigation = useNavigation<any>();
  const {width} = useWindowDimensions();
  const cardWidth = Math.floor((width - PADDING * 2 - GAP * (COLUMNS - 1)) / COLUMNS);
  const [images, setImages] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<'reset' | 'page' | null>(null);
  const [isPremium, setIsPremium] = useState(false);
  const cursors = useRef<PremiumWallpaperCursors>({});
  const loadedImages = useRef<string[]>([]);
  const inFlight = useRef(false);

  const groups = useMemo(() => {
    const list: string[][] = [];
    for (let i = 0; i < images.length; i += CHUNK) {
      list.push(images.slice(i, i + CHUNK));
    }
    return list;
  }, [images]);

  useEffect(() => {
    checkIsPremiumUser().then(setIsPremium);
  }, []);

  const load = useCallback(async (reset: boolean, refresh = false) => {
    if (inFlight.current) {
      return [];
    }
    inFlight.current = true;
    setLoading(true);
    setRefreshing(refresh);
    setError(null);
    try {
      const page = await fetchPremiumWallpaperPage(reset ? {} : cursors.current);
      if (reset && page.failed && Object.keys(page.nextCursors).length === 0) {
        setError('reset');
        return [];
      }
      cursors.current = page.nextCursors;
      const previous = reset ? [] : loadedImages.current;
      const seen = new Set(previous);
      const added = page.urls.filter(url => {
        if (seen.has(url)) {
          return false;
        }
        seen.add(url);
        return true;
      });
      loadedImages.current = [...previous, ...added];
      setImages(loadedImages.current);
      setHasMore(page.hasMore);
      setError(page.failed ? 'page' : null);
      return added;
    } catch {
      setError(reset ? 'reset' : 'page');
      return [];
    } finally {
      inFlight.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(true);
  }, [load]);

  const loadMore = useCallback(() => (
    hasMore && !error ? load(false) : Promise.resolve([])
  ), [error, hasMore, load]);

  const openWallpaper = useCallback((imageUri: string, initialIndex: number) => {
    navigation.navigate('FullImageScreen', {
      imageUri,
      images: loadedImages.current,
      initialIndex,
      onLoadMore: loadMore,
    });
  }, [loadMore, navigation]);

  const renderGroup = useCallback(({item: group, index: groupIndex}: {item: string[]; index: number}) => (
    <WallpaperGroup
      group={group}
      groupIndex={groupIndex}
      cardWidth={cardWidth}
      isPremium={isPremium}
      onOpen={openWallpaper}
    />
  ), [cardWidth, isPremium, openWallpaper]);

  return (
    <View style={styles.screen}>
      <FlatList
        data={groups}
        keyExtractor={(_, index) => `home-group-${index}`}
        contentContainerStyle={styles.content}
        renderItem={renderGroup}
        ListEmptyComponent={loading ? (
          <View style={styles.loaderContainer}>
            <LottieView
              source={require('../assets/flashrunner.json')}
              autoPlay
              loop
              speed={1.4}
              style={{width: scale(85), height: scale(85)}}
            />
          </View>
        ) : (
          <Text style={styles.status}>{error ? 'Couldn’t load Premium wallpapers.' : 'No Premium wallpapers available yet.'}</Text>
        )}
        ListFooterComponent={
          loading && !refreshing && images.length > 0
            ? (
              <View style={{paddingVertical: scale(14), alignItems: 'center'}}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            )
            : !loading && (error || hasMore) ? (
              <Pressable accessibilityRole="button" onPress={() => load(error === 'reset')}>
                <Text style={[styles.status, styles.action]}>{error ? 'Try again' : 'Load more'}</Text>
              </Pressable>
            ) : null
        }
        refreshing={refreshing}
        onRefresh={() => load(true, true)}
        onEndReached={() => {
          if (images.length > 0) {
            loadMore();
          }
        }}
        onEndReachedThreshold={0.5}
        initialNumToRender={2}
        maxToRenderPerBatch={3}
        updateCellsBatchingPeriod={16}
        windowSize={5}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: colors.background},
  content: {flexGrow: 1, padding: PADDING, paddingBottom: 16},
  gridRow: {flexDirection: 'row', flexWrap: 'wrap', gap: GAP, marginBottom: GAP},
  adWrapper: {width: '100%', alignItems: 'center', marginVertical: 8},
  card: {aspectRatio: 9 / 16, borderRadius: 12, overflow: 'hidden', backgroundColor: '#D4D5EA'},
  pressed: {opacity: 0.72},
  image: {width: '100%', height: '100%'},
  status: {padding: 18, textAlign: 'center', color: colors.primary},
  action: {fontWeight: '800'},
  loaderContainer: {flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background},
});
