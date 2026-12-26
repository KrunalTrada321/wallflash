import React, {type PropsWithChildren, useEffect, useState} from 'react';
import {
  Animated, Easing, Image, StyleSheet, View, type StyleProp, type ViewStyle,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';

function SkeletonPulse({children, style}: PropsWithChildren<{style?: StyleProp<ViewStyle>}>) {
  const [progress] = useState(() => new Animated.Value(0));
  const opacity = progress.interpolate({inputRange: [0, 0.5, 1], outputRange: [1, 0.48, 1]});

  useEffect(() => {
    const animation = Animated.loop(Animated.timing(progress, {
      toValue: 1, duration: 1300, easing: Easing.linear,
      useNativeDriver: true, isInteraction: false,
    }));
    animation.start();
    return () => animation.stop();
  }, [progress]);

  return (
    <Animated.View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[style, {opacity}]}>
      {children}
    </Animated.View>
  );
}

export function WallpaperSkeleton({style}: {style: StyleProp<ViewStyle>}) {
  return <SkeletonPulse style={[styles.placeholder, style]} />;
}

export function WallpaperSkeletonGrid({
  columns, rows = 2, tile, rowStyle,
}: {
  columns: number;
  rows?: number;
  tile: StyleProp<ViewStyle>;
  rowStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <SkeletonPulse>
      {Array.from({length: rows}, (_, row) => (
        <View key={row} style={[styles.row, rowStyle]}>
          {Array.from({length: columns}, (_tile, column) => (
            <View key={column} style={[styles.placeholder, tile]} />
          ))}
        </View>
      ))}
    </SkeletonPulse>
  );
}

type WallpaperImageProps = {
  uri: string;
  style: StyleProp<ViewStyle>;
  thumbnail?: boolean;
};

function ImageRequest({uri, style, thumbnail}: WallpaperImageProps) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(uri ? 'loading' : 'failed');

  return (
    <View style={[style, styles.frame]}>
      {status === 'loading' && <WallpaperSkeleton style={StyleSheet.absoluteFillObject} />}
      {status === 'failed' ? (
        <View accessible accessibilityRole="image" accessibilityLabel="Wallpaper image unavailable" style={styles.error}>
          <Ionicons name="image-outline" size={22} color="#555974" />
        </View>
      ) : (
        <Image
          source={{uri}}
          fadeDuration={0}
          resizeMode="cover"
          resizeMethod={thumbnail ? 'resize' : 'auto'}
          style={StyleSheet.absoluteFill}
          onLoad={() => setStatus('ready')}
          onError={() => setStatus('failed')}
        />
      )}
    </View>
  );
}

export function WallpaperImage(props: WallpaperImageProps) {
  return <ImageRequest key={props.uri} {...props} />;
}

const styles = StyleSheet.create({
  frame: {overflow: 'hidden'},
  row: {flexDirection: 'row'},
  placeholder: {backgroundColor: '#CBCDE0'},
  error: {flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E1E2EB'},
});
