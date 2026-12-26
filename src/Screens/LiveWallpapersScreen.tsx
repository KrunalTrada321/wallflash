import {WallpaperImage, WallpaperSkeletonGrid} from '../Components/WallpaperImage';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
    AppState, FlatList, Pressable, StyleSheet, Text, View,
    useWindowDimensions, type ViewToken,
} from 'react-native';
import {useIsFocused, useNavigation, type NavigationProp} from '@react-navigation/native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import LinearGradient from 'react-native-linear-gradient';
import {scale} from 'react-native-size-matters';
import Video, {ViewType} from 'react-native-video';
import {
    fetchLiveWallpaperPage, type LiveWallpaper, type LiveWallpaperCursor,
} from '../API/ApiHelper';
import ShortBanner from '../Components/ShortBanner';
import {colors} from '../Styling/colors';

type LiveWallpaperLinks = {
    FullImageScreen: {liveWallpaper: LiveWallpaper};
    CustomLiveWallpaper: undefined;
};

const PREVIEW_BUFFER = {
    minBufferMs: 1500,
    maxBufferMs: 4500,
    bufferForPlaybackMs: 500,
    bufferForPlaybackAfterRebufferMs: 1000,
    cacheSizeMB: 32,
};

function WallpaperCard({item, width, playing, onPress}: {
    item: LiveWallpaper;
    width: number;
    playing: boolean;
    onPress: () => void;
}) {
    const previewUri = item.previewUrl ?? item.videoUrl;
    const [failedSource, setFailedSource] = useState<string>();
    const [ready, setReady] = useState(false);
    const [mounted, setMounted] = useState(playing);
    const source = failedSource === previewUri ? item.videoUrl : previewUri;
    const showVideo = (mounted || playing) && failedSource !== item.videoUrl;
    const videoSource = useMemo(() => ({uri: source, bufferConfig: PREVIEW_BUFFER}), [source]);

    useEffect(() => {
        if (playing && !mounted) {
            setMounted(true);
        }
    }, [playing, mounted]);

    useEffect(() => {
        setReady(false);
    }, [source]);

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.title ?? 'Preview live wallpaper'}
            onPress={onPress}
            style={({pressed}) => [styles.card, {width}, pressed && styles.pressed]}>
            {item.thumbnailUrl && (
                <WallpaperImage uri={item.thumbnailUrl} style={StyleSheet.absoluteFillObject} thumbnail />
            )}
            {showVideo && (
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    <Video
                        key={source}
                        source={videoSource}
                        style={StyleSheet.absoluteFill}
                        viewType={ViewType.TEXTURE}
                        resizeMode="cover"
                        repeat
                        muted
                        paused={!playing}
                        disableFocus
                        preventsDisplaySleepDuringVideoPlayback={false}
                        onLoad={() => setReady(true)}
                        onReadyForDisplay={() => setReady(true)}
                        onProgress={({currentTime}) => {
                            if (currentTime > 0 && !ready) {
                                setReady(true);
                            }
                        }}
                        onError={() => setFailedSource(source)}
                    />
                </View>
            )}
            {!(showVideo && ready) && (
                <Ionicons name="play" size={25} color={colors.white} style={styles.placeholderIcon} />
            )}
            {item.title && (
                <Text numberOfLines={1} style={styles.cardTitle}>{item.title}</Text>
            )}
        </Pressable>
    );
}

export default function LiveWallpapersScreen() {
    const navigation = useNavigation<NavigationProp<LiveWallpaperLinks>>();
    const focused = useIsFocused();
    const {width} = useWindowDimensions();
    const cardWidth = (Math.min(width, 760) - 40) / 2;
    const skeletonTile = [styles.card, {width: cardWidth}];
    const [foreground, setForeground] = useState(AppState.currentState === 'active');
    const [items, setItems] = useState<LiveWallpaper[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<'refresh' | 'page' | null>(null);
    const [hasMore, setHasMore] = useState(false);
    const [playingIds, setPlayingIds] = useState<string[]>([]);
    const cursor = useRef<LiveWallpaperCursor | null>(null);
    const inFlight = useRef(false);

    useEffect(() => {
        const subscription = AppState.addEventListener('change', state => {
            setForeground(state === 'active');
        });
        return () => subscription.remove();
    }, []);

    const load = useCallback(async (reset: boolean, refresh = false) => {
        if (inFlight.current || (!reset && !cursor.current)) {
            return;
        }
        inFlight.current = true;
        setLoading(true);
        setRefreshing(refresh);
        setError(null);
        try {
            const page = await fetchLiveWallpaperPage(reset ? null : cursor.current);
            cursor.current = page.nextCursor;
            setHasMore(Boolean(page.nextCursor));
            setItems(previous => {
                const next = reset ? page.items : [
                    ...previous,
                    ...page.items.filter(item => !previous.some(existing => existing.id === item.id)),
                ];
                if (reset) {
                    setPlayingIds(next.slice(0, 4).map(item => item.id));
                }
                return next;
            });
        } catch {
            setError(reset ? 'refresh' : 'page');
        } finally {
            inFlight.current = false;
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        load(true);
    }, [load]);

    const viewabilityConfig = useRef({itemVisiblePercentThreshold: 30, minimumViewTime: 100}).current;
    const onViewableItemsChanged = useRef(({viewableItems}: {viewableItems: ViewToken<LiveWallpaper>[]}) => {
        const next = viewableItems.slice(0, 4).map(({item}) => item.id);
        if (next.length === 0) {
            return;
        }
        setPlayingIds(previous => (
            previous.length === next.length && previous.every((id, index) => id === next[index])
                ? previous : next
        ));
    }).current;

    return (
        <View style={styles.screen}>
            <FlatList
                data={items}
                keyExtractor={item => item.id}
                numColumns={2}
                columnWrapperStyle={styles.row}
                contentContainerStyle={styles.content}
                ListHeaderComponent={(
                    <View>
                        <LinearGradient
                            colors={['#292050', '#181230']}
                            start={{x: 0, y: 0}}
                            end={{x: 1, y: 1}}
                            style={styles.headerBanner}>
                            <View style={styles.headerIconBox}>
                                <Ionicons name="videocam" size={scale(20)} color={colors.flashColor} />
                            </View>
                            <View style={styles.headerTextWrap}>
                                <Text accessibilityRole="header" style={styles.heading}>Live Wallpapers</Text>
                                <Text style={styles.subheading}>Animated & video backgrounds</Text>
                            </View>
                        </LinearGradient>
                        <ShortBanner />
                    </View>
                )}
                initialNumToRender={4}
                windowSize={5}
                onViewableItemsChanged={onViewableItemsChanged}
                viewabilityConfig={viewabilityConfig}
                refreshing={refreshing}
                onRefresh={() => load(true, true)}
                onEndReachedThreshold={0.4}
                onEndReached={() => {
                    if (!error && items.length > 0) {
                        load(false);
                    }
                }}
                renderItem={({item}) => (
                    <WallpaperCard
                        item={item}
                        width={cardWidth}
                        playing={focused && foreground && playingIds.includes(item.id)}
                        onPress={() => navigation.navigate('FullImageScreen', {liveWallpaper: item})}
                    />
                )}
                ListEmptyComponent={loading ? (
                    <WallpaperSkeletonGrid columns={2} tile={skeletonTile} rowStyle={styles.row} />
                ) : (
                    <View style={styles.empty}>
                        <Ionicons name="videocam-outline" size={34} color={colors.primary} />
                        <Text accessibilityRole="header" style={styles.emptyTitle}>
                            {error ? 'Couldn’t load live wallpapers' : 'No live wallpapers available yet'}
                        </Text>
                        {error && (
                            <Pressable accessibilityRole="button" onPress={() => load(error === 'refresh')}>
                                <Text style={styles.retry}>Try again</Text>
                            </Pressable>
                        )}
                    </View>
                )}
                ListFooterComponent={items.length > 0 && loading && !refreshing ? (
                    <WallpaperSkeletonGrid columns={2} rows={1} tile={skeletonTile} rowStyle={styles.row} />
                ) : !loading && (hasMore || (error === 'refresh' && items.length > 0)) ? (
                    <Pressable accessibilityRole="button" style={styles.footer} onPress={() => load(error === 'refresh')}>
                        <Text style={styles.retry}>{error ? 'Try again' : 'Load more'}</Text>
                    </Pressable>
                ) : null}
            />

            <Pressable
                accessibilityRole="button"
                accessibilityLabel="Set a custom live wallpaper"
                onPress={() => navigation.navigate('CustomLiveWallpaper')}
                style={({pressed}) => [styles.addButton, pressed && styles.pressed]}>
                <Ionicons name="add" size={31} color={colors.primary} />
            </Pressable>
        </View>
    );
}

const styles = StyleSheet.create({
    screen: {flex: 1, backgroundColor: colors.background},
    content: {flexGrow: 1, width: '100%', maxWidth: 760, alignSelf: 'center', padding: 14, paddingBottom: 88},
    headerBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(12),
        paddingHorizontal: scale(14),
        paddingVertical: scale(13),
        borderRadius: scale(16),
        marginBottom: scale(14),
        elevation: 4,
        shadowColor: '#000',
        shadowOffset: {width: 0, height: 2},
        shadowOpacity: 0.16,
        shadowRadius: 5,
    },
    headerIconBox: {
        width: scale(38),
        height: scale(38),
        borderRadius: scale(12),
        backgroundColor: 'rgba(93, 226, 251, 0.16)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerTextWrap: {flex: 1},
    heading: {color: colors.white, fontSize: scale(18), fontWeight: '800'},
    subheading: {color: '#D5D7F2', fontSize: scale(12), fontWeight: '600', marginTop: scale(2)},
    row: {gap: 12, marginBottom: 12},
    card: {
        aspectRatio: 9 / 16, alignItems: 'center', justifyContent: 'center',
        backgroundColor: '#D4D5EA', borderRadius: 16, overflow: 'hidden',
    },
    placeholderIcon: {
        overflow: 'hidden', backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 26,
        padding: 12,
    },
    cardTitle: {
        position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.58)',
        paddingVertical: 9, paddingHorizontal: 12, color: colors.white, fontWeight: '700',
    },
    empty: {flex: 1, minHeight: 280, justifyContent: 'center', alignItems: 'center', gap: 12, padding: 24},
    emptyTitle: {color: colors.primary, fontSize: 17, fontWeight: '700', textAlign: 'center'},
    retry: {color: colors.primary, fontWeight: '700', padding: 9, textAlign: 'center'},
    footer: {alignSelf: 'center', padding: 10},
    addButton: {
        position: 'absolute', right: 18, bottom: 18, width: 56, height: 56, borderRadius: 28,
        backgroundColor: colors.flashColor, justifyContent: 'center', alignItems: 'center',
    },
    pressed: {opacity: 0.72},
});
