import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  ActivityIndicator, View, FlatList, Image, StyleSheet, RefreshControl, TouchableOpacity, Text, Dimensions,
} from 'react-native';
import { colors } from '../Styling/colors';
import { fetchImagesFromFirestore, PAGE_LIMIT, hasMoreDocs, PREMIUM_WALLPAPER_COLLECTIONS, type PremiumWallpaperCollection } from '../API/ApiHelper';
import Back from '../Components/Back';
import { useNavigation } from '@react-navigation/native';
import { scale } from 'react-native-size-matters';
import NetInfo from '@react-native-community/netinfo';
import {WallpaperImage, WallpaperSkeletonGrid} from '../Components/WallpaperImage';
import FlashMessage, { showMessage } from 'react-native-flash-message';
import SqareAd from '../Components/SqareAd';
import { checkIsPremiumUser } from '../Components/Useinterstitialad';
import LottieView from 'lottie-react-native';

const SCREEN_WIDTH = Dimensions.get('window').width;

// ─── Pixel-perfect width constants (must stay in sync) ───────────────────────
const NUM_COLUMNS  = 3;
const HORIZ_PAD    = scale(6);   // contentContainerStyle paddingHorizontal
const IMAGE_MARGIN = scale(2.8); // matches styles.image margin
const IMAGE_WIDTH  = Math.floor(
  (SCREEN_WIDTH - HORIZ_PAD * 2 - IMAGE_MARGIN * 2 * NUM_COLUMNS) / NUM_COLUMNS
);
// ─────────────────────────────────────────────────────────────────────────────

const CHUNK = 15;

const PrimeImages = ({ route }: any) => {
  const categoryName = PREMIUM_WALLPAPER_COLLECTIONS.find(name => name === route.params?.categoryName);

  if (categoryName) {
    return <PremiumAlbum key={categoryName} categoryName={categoryName} title={categoryName.slice('Prime'.length)} />;
  }
  return (
    <View style={styles.container}>
      <Back categoryName="Premium Wallpapers" />
      <Text style={styles.noMoreText}>Premium collection unavailable.</Text>
    </View>
  );
};

const PremiumAlbum = ({categoryName, title}: {categoryName: PremiumWallpaperCollection; title: string}) => {
  const [images, setImages]           = useState<string[]>([]);
  const [loading, setLoading]         = useState(true);
  const [refreshing, setRefreshing]   = useState(false);
  const [hasMore, setHasMore]         = useState(true);
  const [isConnected, setIsConnected] = useState<boolean | null>(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [isPremium, setIsPremium]     = useState(false);
  const isLoadingMoreRef = useRef(false);

  const navigation = useNavigation<any>();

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

  useEffect(() => {
    let isMounted = true;
    const checkInternetOnStart = async () => {
      const netState = await NetInfo.fetch();
      if (!isMounted) return;
      setIsConnected(netState.isConnected);
      if (!netState.isConnected) {
        showMessage({ message: "No Internet Connection", description: "Please check your internet and try again.", type: "danger" });
      } else {
        fetchCategoryImages(true);
      }
    };

    checkInternetOnStart();

    const unsubscribe = NetInfo.addEventListener(state => {
      if (!isMounted) return;
      setIsConnected(state.isConnected);
      if (!state.isConnected) {
        showMessage({ message: "No Internet Connection", description: "Please check your internet and try again.", type: "danger" });
      } else if (images.length === 0) {
        fetchCategoryImages(true);
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [categoryName]);

  const fetchCategoryImages = async (reset = false) => {
    if (!isConnected) { setLoading(false); return []; }
    if (reset) setLoading(true);

    try {
      const fetched = await fetchImagesFromFirestore([categoryName], reset);
      const moreAvailable = (hasMoreDocs[categoryName] ?? (fetched.length >= PAGE_LIMIT)) && fetched.length > 0;

      if (reset) {
        setImages(fetched);
        setHasMore(moreAvailable);
        return fetched;
      } else {
        if (fetched.length > 0) {
          setImages(prev => {
            const existing = new Set(prev);
            const uniqueNew = fetched.filter(url => !existing.has(url));
            return [...prev, ...uniqueNew];
          });
        }
        setHasMore(moreAvailable);
        return fetched;
      }
    } catch (e) {
      console.log('❌ Error fetching images:', e);
      return [];
    } finally {
      if (reset) setLoading(false);
    }
  };

  const handleLoadMore = async () => {
    if (!hasMore || loadingMore || loading || refreshing || isLoadingMoreRef.current) return [];
    isLoadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const newImgs = await fetchCategoryImages(false);
      return newImgs || [];
    } finally {
      isLoadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setHasMore(true);
    await fetchCategoryImages(true);
    setRefreshing(false);
  };

  // ─── No internet ─────────────────────────────────────────────────────────────
  if (!isConnected) {
    return (
      <View style={{ flex: 1 }}>
        <Back categoryName={categoryName} />
        <FlashMessage position="top" />
        <View style={styles.noInternetContainer}>
          <Image style={{ height: scale(35), width: scale(35) }} source={require('../assets/no-wifi.png')} />
          <Text style={styles.noInternetText}>No Internet</Text>
        </View>
      </View>
    );
  }

  // ─── Initial loader ───────────────────────────────────────────────────────────
  if (loading && images.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.white }}>
        <Back categoryName={`${title} 👑`} />
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <LottieView
            source={require('../assets/flashrunner.json')}
            autoPlay loop speed={1.4}
            style={{ width: scale(85), height: scale(85) }}
          />
        </View>
      </View>
    );
  }

  const renderGroup = ({item: group, index: groupIndex}: {item: string[]; index: number}) => (
    <View>
      <View style={styles.gridRow}>
        {group.map((item, i) => {
          const globalIndex = groupIndex * CHUNK + i;
          return (
            <TouchableOpacity
              key={`${item}-${globalIndex}`}
              accessibilityRole="button"
              accessibilityLabel={`Open ${title} wallpaper ${globalIndex + 1}`}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('FullImageScreen', {
                imageUri: item, images, initialIndex: globalIndex, onLoadMore: handleLoadMore,
              })}>
              <WallpaperImage uri={item} style={styles.image} thumbnail />
            </TouchableOpacity>
          );
        })}
      </View>

      {!isPremium && group.length >= CHUNK && (
        <View style={styles.adWrapper}>
          <SqareAd />
        </View>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      <Back categoryName={`${title} 👑`} />
      <FlashMessage position="top" />

      <FlatList
        data={groups}
        keyExtractor={(_, index) => `prime-group-${index}`}
        maxToRenderPerBatch={3}
        updateCellsBatchingPeriod={16}
        windowSize={5}
        initialNumToRender={2}
        contentContainerStyle={{ paddingHorizontal: HORIZ_PAD, paddingBottom: scale(50) }}
        renderItem={renderGroup}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={() => {
          if (loadingMore) {
            return (
              <View style={{ paddingVertical: scale(12), alignItems: 'center' }}>
                <ActivityIndicator size="small" color="#000000" />
              </View>
            );
          }
          if (!hasMore) {
            return <Text style={styles.noMoreText}>No more images</Text>;
          }
          return null;
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.white,
  },
  noInternetContainer: {
    flex: 1, justifyContent: 'center', alignItems: 'center',
    backgroundColor: colors.white,
  },
  noInternetText: {
    fontSize: scale(18), fontWeight: '600',
    color: colors.redLight, textAlign: 'center', marginTop: scale(10),
  },

  // ── Manual grid ───────────────────────────────────────────────────────────────
  gridRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  adWrapper: {
    width: '100%',
    alignItems: 'center',
    marginBottom: scale(15),
  },
  image: {
    width: IMAGE_WIDTH,      // pixel-perfect 1/3 — always 3 columns on every device
    aspectRatio: 9 / 16,
    margin: IMAGE_MARGIN,    // must stay in sync with IMAGE_MARGIN constant above
    borderRadius: 15,
    backgroundColor: '#D4D5EA',
  },
  noMoreText: {
    textAlign: 'center',
    paddingVertical: 10,
    fontSize: scale(16),
    color: 'gray',
  },
});

export default PrimeImages;
