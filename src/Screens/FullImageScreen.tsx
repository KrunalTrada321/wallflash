import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  View,
  Image,
  StyleSheet,
  Dimensions,
  TouchableOpacity,
  TouchableWithoutFeedback,
  ActivityIndicator,
  Text,
  Animated,
  Alert,
  PermissionsAndroid,
  Platform,
  FlatList,
  Easing,
  BackHandler,
  requireNativeComponent,
  type ViewProps,
} from "react-native";
import { useIsFocused, useNavigation, useRoute } from "@react-navigation/native";
import { colors } from "../Styling/colors";
import Ionicons from "react-native-vector-icons/Ionicons";
import MaterialCommunityIcons from "react-native-vector-icons/MaterialCommunityIcons";
import { scale } from "react-native-size-matters";
import RNFS from "react-native-fs";
import RNFetchBlob from "rn-fetch-blob";
import { showMessage } from "react-native-flash-message";
import FlashMessage from "react-native-flash-message";
import AsyncStorage from "@react-native-async-storage/async-storage";
import LinearGradient from "react-native-linear-gradient";
import GameSound from "../Utils/GameSoundEffects";
import FavoritesManager from "../Utils/FavoritesManager";
import { wallpaper, type WallpaperTarget } from "../Utils/Wallpaper";
import FullPreviewBannerAd from "../Components/FullPreviewBannerAd";
import { checkIsPremiumUser, useGameInterstitialAd } from "../Components/Useinterstitialad";

const { width, height } = Dimensions.get("window");
const ParallaxPreview = Platform.OS === "android"
  ? requireNativeComponent<ViewProps & { imagePath: string; active: boolean }>("WallFlashParallaxPreview")
  : null;

type SlideItem =
  | { type: 'image'; uri: string; originalIndex: number }
  | { type: 'ad'; id: string };

const FullImageScreen = () => {
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const route = useRoute<any>();
  const { imageUri, images = [], initialIndex = 0, onLoadMore } = route.params || {};

  const [localImages, setLocalImages] = useState(images);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [isPremium, setIsPremium] = useState(false);
  const [screenHeight, setScreenHeight] = useState(height);
  const { showNaturalAd } = useGameInterstitialAd({ transitionInterval: 1, cooldownSeconds: 35 });

  useEffect(() => {
    checkIsPremiumUser().then(setIsPremium);
  }, []);

  const safeInitialIndex =
    typeof initialIndex === "number" && initialIndex >= 0 && initialIndex < images.length
      ? initialIndex
      : (imageUri && images.length > 0 && images.indexOf(imageUri) >= 0 ? images.indexOf(imageUri) : 0);

  // Build slide items: after every 8 wallpaper images, insert a Native Ad
  const buildSlides = useCallback(
    (imageList: string[], premium: boolean): SlideItem[] => {
      if (premium || !imageList || imageList.length === 0) {
        return (imageList || []).map((uri, idx) => ({
          type: 'image',
          uri,
          originalIndex: idx,
        }));
      }

      const result: SlideItem[] = [];
      let imageCounter = 0;

      for (let i = 0; i < imageList.length; i++) {
        // After every 8 images, insert a Native Ad slide
        if (imageCounter > 0 && imageCounter % 8 === 0) {
          result.push({
            type: 'ad',
            id: `full-ad-${i}`,
          });
        }

        result.push({
          type: 'image',
          uri: imageList[i],
          originalIndex: i,
        });
        imageCounter++;
      }

      return result;
    },
    []
  );

  const slides = useMemo(() => {
    return buildSlides(localImages, isPremium);
  }, [localImages, isPremium, buildSlides]);

  const initialSlideIndex = useMemo(() => {
    if (isPremium) return safeInitialIndex;
    const computed = safeInitialIndex + Math.floor(safeInitialIndex / 8);
    return Math.max(0, Math.min(computed, (slides.length || 1) - 1));
  }, [safeInitialIndex, isPremium, slides.length]);

  const [currentIndex, setCurrentIndex] = useState(initialSlideIndex);
  const currentSlide = slides[currentIndex];
  const isAdActive = currentSlide?.type === 'ad';
  const currentImageUri: string =
    currentSlide && currentSlide.type === 'image'
      ? currentSlide.uri
      : (localImages[safeInitialIndex] || localImages[0] || imageUri || '');

  const scrollX = useRef(new Animated.Value(initialSlideIndex * width)).current;


  const [isLiked, setIsLiked] = useState<boolean>(() => {
    return currentImageUri ? FavoritesManager.isLikedSync(currentImageUri) : false;
  });

  // Ensure isLiked synchronizes when the viewed image changes
  useEffect(() => {
    if (!currentImageUri) {
      setIsLiked(false);
      return;
    }
    // Instant sync check from memory cache
    setIsLiked(FavoritesManager.isLikedSync(currentImageUri));

    let isMounted = true;
    FavoritesManager.isLikedAsync(currentImageUri).then((liked) => {
      if (isMounted) {
        setIsLiked(liked);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [currentImageUri]);

  // Subscribe to changes from FavoritesManager
  useEffect(() => {
    const unsubscribe = FavoritesManager.addListener((likedSet) => {
      if (currentImageUri) {
        setIsLiked(likedSet.has(currentImageUri));
      }
    });
    return unsubscribe;
  }, [currentImageUri]);

  const heartScale = useRef(new Animated.Value(0)).current;
  const heartOpacity = useRef(new Animated.Value(0)).current;
  const lastTapRef = useRef(0);

  const handleDoubleTap = async () => {
    const now = Date.now();
    const DOUBLE_PRESS_DELAY = 300;
    if (now - lastTapRef.current < DOUBLE_PRESS_DELAY) {
      if (!isLiked) {
        await toggleLike();
      }
      
      Animated.sequence([
        Animated.parallel([
          Animated.spring(heartScale, {
            toValue: 1,
            friction: 5,
            tension: 100,
            useNativeDriver: true,
          }),
          Animated.timing(heartOpacity, {
            toValue: 1,
            duration: 100,
            useNativeDriver: true,
          }),
        ]),
        Animated.delay(500),
        Animated.parallel([
          Animated.timing(heartScale, {
            toValue: 0.5,
            duration: 200,
            useNativeDriver: true,
          }),
          Animated.timing(heartOpacity, {
            toValue: 0,
            duration: 200,
            useNativeDriver: true,
          }),
        ])
      ]).start(() => {
        heartScale.setValue(0);
      });
    }
    lastTapRef.current = now;
  };
  const [isDownloading, setIsDownloading] = useState(false);
  const [isSettingWallpaper, setisSettingWallpaper] = useState(false);
  const wallpaperBusy = useRef(false);
  const [conversionUri, setConversionUri] = useState<string | null>(null);
  const [parallaxPreview, setParallaxPreview] = useState<{ uri: string; path: string } | null>(null);
  const is3D = !isAdActive && !!conversionUri && conversionUri === currentImageUri;
  const parallaxPath = is3D && parallaxPreview?.uri === currentImageUri ? parallaxPreview.path : null;
  const [showTutorial, setShowTutorial] = useState(false);

  useEffect(() => {
    if (!wallpaper || !conversionUri) return;
    let cancelled = false;
    let preparedPath: string | undefined;
    const removePreview = (path: string) => RNFS.unlink(path).catch(() => {});

    wallpaper.prepareParallaxImage(conversionUri).then(path => {
      if (cancelled) {
        void removePreview(path);
        return;
      }
      preparedPath = path;
      setParallaxPreview({ uri: conversionUri, path });
    }).catch(error => {
      if (cancelled) return;
      setConversionUri(null);
      showMessage({
        message: "Couldn’t convert to 3D",
        description: error instanceof Error ? error.message : "Try another image.",
        type: "danger",
      });
    });

    return () => {
      cancelled = true;
      if (preparedPath) void removePreview(preparedPath);
    };
  }, [conversionUri]);

  const toggleParallax = () => {
    GameSound.playClick();
    setParallaxPreview(null);
    setConversionUri(is3D ? null : currentImageUri);
  };

  const renderImage = (uri: string, active: boolean) => (
    <>
      <Image source={{ uri }} style={{ width, height: screenHeight }} resizeMode="cover" />
      {ParallaxPreview && active && parallaxPath && (
        <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
          <ParallaxPreview style={StyleSheet.absoluteFillObject} imagePath={parallaxPath} active={isFocused} />
        </View>
      )}
    </>
  );

  useEffect(() => {
    if (images.length > 1) {
      AsyncStorage.getItem("swipe_tutorial_seen").then(val => {
        if (!val) {
          setShowTutorial(true);
        }
      });
    }
  }, [images]);

  const handleDismissTutorial = () => {
    setShowTutorial(false);
    AsyncStorage.setItem("swipe_tutorial_seen", "true");
  };

  const [isModalOpen, setIsModalOpen] = useState(false);
  const isAnimatingRef = useRef(false);
  const genieProgress = useRef(new Animated.Value(0)).current;
  const buttonScale = useRef(new Animated.Value(1)).current;

  // Exact coordinates of the Set Wallpaper button relative to screen center
  const [buttonOrigin, setButtonOrigin] = useState({
    x: -scale(29),
    y: height / 2 - scale(42),
  });

  const onButtonContainerLayout = (event: any) => {
    const { y, height: h } = event.nativeEvent.layout;
    if (h > 0) {
      const btnCenterY = y + h / 2;
      const screenCenterY = height / 2;
      setButtonOrigin(prev => ({
        ...prev,
        y: btnCenterY - screenCenterY,
      }));
    }
  };

  const onSetWallpaperBtnLayout = (event: any) => {
    const { width: btnW } = event.nativeEvent.layout;
    if (btnW > 0) {
      const gap = scale(10);
      const downloadBtnW = scale(48);
      const calculatedX = -(gap + downloadBtnW) / 2;
      setButtonOrigin(prev => ({
        ...prev,
        x: calculatedX,
      }));
    }
  };

  useEffect(() => {
    if (!isModalOpen) return;
    const backAction = () => {
      hidePopup();
      return true;
    };
    const backHandler = BackHandler.addEventListener(
      "hardwareBackPress",
      backAction
    );
    return () => backHandler.remove();
  }, [isModalOpen]);

  const showPopup = () => {
    GameSound.playClick();
    if (isAnimatingRef.current) return;
    isAnimatingRef.current = true;
    setIsModalOpen(true);
    genieProgress.setValue(0);

    // Button squashes down slightly as the genie emerges from it
    Animated.sequence([
      Animated.timing(buttonScale, { toValue: 0.86, duration: 90, useNativeDriver: true }),
      Animated.spring(buttonScale, { toValue: 1, friction: 5, tension: 85, useNativeDriver: true }),
    ]).start();

    // 460ms snappy yet visible genie emergence
    Animated.timing(genieProgress, {
      toValue: 1,
      duration: 460,
      easing: Easing.bezier(0.18, 0.9, 0.22, 1),
      useNativeDriver: true,
    }).start(() => {
      isAnimatingRef.current = false;
    });
  };

  const hidePopup = () => {
    if (isAnimatingRef.current) return;
    isAnimatingRef.current = true;

    // 380ms smooth suction directly into the button
    Animated.timing(genieProgress, {
      toValue: 0,
      duration: 380,
      easing: Easing.bezier(0.25, 0.1, 0.25, 1),
      useNativeDriver: true,
    }).start(() => {
      setIsModalOpen(false);
      isAnimatingRef.current = false;

      // Button absorbs genie with an elastic spring catch
      Animated.sequence([
        Animated.timing(buttonScale, { toValue: 0.88, duration: 80, useNativeDriver: true }),
        Animated.spring(buttonScale, { toValue: 1, friction: 4, tension: 90, useNativeDriver: true }),
      ]).start();
    });
  };

  // Interpolations for the Genie transformation
  const animOpacity = genieProgress.interpolate({
    inputRange: [0, 0.12, 1],
    outputRange: [0, 1, 1],
  });

  const backdropOpacity = genieProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
  });

  // Moves from the Set Wallpaper button's exact position to screen center (0, 0)
  const animTranslateX = genieProgress.interpolate({
    inputRange: [0, 0.4, 0.75, 1],
    outputRange: [buttonOrigin.x, buttonOrigin.x * 0.4, buttonOrigin.x * 0.08, 0],
  });

  // Vertical movement strictly coordinated with scaleY to ensure the bottom edge stays above/at the button
  const animTranslateY = genieProgress.interpolate({
    inputRange: [0, 0.25, 0.65, 1],
    outputRange: [buttonOrigin.y, buttonOrigin.y * 0.65, buttonOrigin.y * 0.15, 0],
  });

  // Scale X: narrow at button, widens smoothly as it ascends
  const animScaleX = genieProgress.interpolate({
    inputRange: [0, 0.25, 0.65, 1],
    outputRange: [0.06, 0.26, 0.85, 1],
  });

  // Scale Y: compresses as it descends, so bottom NEVER overshoots or goes outside the button!
  const animScaleY = genieProgress.interpolate({
    inputRange: [0, 0.25, 0.65, 1],
    outputRange: [0.04, 0.35, 0.90, 1],
  });


  const requestStoragePermission = async () => {
    if (Platform.OS === "android") {
      try {
        let permission;
        if (Platform.Version >= 33) {
          permission = PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES;
        } else {
          permission = PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE;
        }

        const granted = await PermissionsAndroid.request(permission);

        if (granted === PermissionsAndroid.RESULTS.DENIED) {
          // If denied, ask again when the user clicks download
          return await PermissionsAndroid.request(permission) === PermissionsAndroid.RESULTS.GRANTED;
        }

        return granted === PermissionsAndroid.RESULTS.GRANTED;
      } catch (error) {
        console.log("Permission request error:", error);
        return false;
      }
    }
    return true;
  };


  const downloadImage = async () => {
    try {
      setIsDownloading(true); // Start loader
      // const hasPermission = await requestStoragePermission();
      // if (!hasPermission) {
      //   Alert.alert("Permission Denied", "You need to allow storage access to download images.");
      //   setIsDownloading(false);
      //   return;
      // }
   
      const fileName = `Wallpaper_${Date.now()}.jpg`;
      const filePath = `${RNFS.CachesDirectoryPath}/${fileName}`;

      const downloadResult = await RNFS.downloadFile({
        fromUrl: currentImageUri,
        toFile: filePath,
      }).promise;

      if (downloadResult.statusCode === 200) {
        saveImageToGalleryAndroid(filePath, fileName);
      } else {
        showMessage({
          message: "Error",
          description: "Failed to download image.",
          type: "danger",
          style: { borderRadius: 15, marginTop: scale(20), marginHorizontal: scale(20) },
        });
      }
    } catch (error) {
      showMessage({
        message: "Error",
        description: "Something went wrong while saving the image.",
        type: "danger",
        style: { borderRadius: 15, marginTop: scale(20), marginHorizontal: scale(20) },
      });
    } finally {
      setIsDownloading(false); // Stop loader
    }
  };



  const saveImageToGalleryAndroid = async (filePath: string, fileName: string) => {
    try {
      const destPath = `${RNFS.PicturesDirectoryPath}/${fileName}`;
      await RNFS.moveFile(filePath, destPath);
      RNFetchBlob.fs.scanFile([{ path: destPath, mime: "image/jpeg" }])
        .then(() => {
          GameSound.playDownloadSuccess();
          showMessage({
            message: "Success",
            description: "Image saved to gallery!",
            type: "success",
            style: { borderRadius: 15, marginTop: scale(40), marginHorizontal: scale(20) },
          });
          // High-intent action: show interstitial with 35s cooldown
          setTimeout(() => {
            showNaturalAd();
          }, 300);

        })
        .catch((err) => {
          console.log("Media Store update error:", err);
        });
    } catch (error) {
      Alert.alert("Error", "Could not save image to gallery.");

      showMessage({
        message: "Error",
        description: "Could not save image to gallery.",
        type: "danger",
        style: { borderRadius: 15, marginTop: scale(20), marginHorizontal: scale(20) },
      });
      console.log(error);
    }
  };


  const setWallpaper = async (type?: WallpaperTarget) => {
    if (!wallpaper || !currentImageUri || wallpaperBusy.current) return;
    if (type ? is3D : !parallaxPath) return;

    wallpaperBusy.current = true;
    try {
      GameSound.playClick();
      if (type) hidePopup();
      setisSettingWallpaper(true);

      if (type) {
        await wallpaper.setImageWallpaper(currentImageUri, type);
      } else if (!parallaxPath || !await wallpaper.setParallaxWallpaper(parallaxPath)) {
        return;
      }
      GameSound.playSetWallpaperSuccess();
      showMessage({
        message: "Success",
        description: "Wallpaper set successfully!",
        type: "success",
        style: { borderRadius: 15, marginTop: scale(40), marginHorizontal: scale(20) },
      });
      // High-intent action: show interstitial with 35s cooldown
      setTimeout(() => {
        showNaturalAd();
      }, 300);

    } catch (error) {
      showMessage({
        message: "Error",
        description: error instanceof Error ? error.message : "Failed to set wallpaper",
        type: "danger",
        style: { borderRadius: 15, marginTop: scale(20), marginHorizontal: scale(20) },
      });
    } finally {
      wallpaperBusy.current = false;
      setisSettingWallpaper(false);
    }
  };


  const toggleLike = async () => {
    if (!currentImageUri) return;
    try {
      const newStatus = await FavoritesManager.toggleLike(currentImageUri);
      setIsLiked(newStatus);
      if (newStatus) {
        GameSound.playLike();
      }
    } catch (error) {
      console.log("Error updating liked images:", error);
    }
  };


  return (
    <View 
      style={styles.container}
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height;
        if (h > 0 && Math.abs(h - screenHeight) > 1) {
          setScreenHeight(h);
        }
      }}
    >
      {slides.length > 0 ? (
        <Animated.FlatList
          data={slides}
          extraData={parallaxPath}
          horizontal
          pagingEnabled
          scrollEnabled={!isSettingWallpaper}
          initialScrollIndex={initialSlideIndex}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item, index) => (item.type === 'ad' ? item.id : `${item.uri}-${index}`)}
          getItemLayout={(data, index) => ({ length: width, offset: width * index, index })}
          onScrollToIndexFailed={() => {}}
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { x: scrollX } } }],
            { useNativeDriver: true }
          )}
          onMomentumScrollEnd={(event) => {
            const index = Math.round(event.nativeEvent.contentOffset.x / width);
            if (index >= 0 && index < slides.length && index !== currentIndex) {
              setCurrentIndex(index);
              setParallaxPreview(null);
              setConversionUri(null);
            }
          }}
          onEndReached={async () => {
            if (onLoadMore && !isLoadingMore && hasMore) {
              setIsLoadingMore(true);
              const newImages = await onLoadMore();
              if (newImages && newImages.length > 0) {
                setLocalImages((prev: any) => [...prev, ...newImages]);
              } else {
                setHasMore(false);
              }
              setIsLoadingMore(false);
            }
          }}
          onEndReachedThreshold={0.5}
          ListFooterComponent={() => 
            isLoadingMore ? (
              <View style={{ width, height: screenHeight, justifyContent: 'center', alignItems: 'center' }}>
                <ActivityIndicator size="large" color={colors.white} />
              </View>
            ) : null
          }
          renderItem={({ item, index }) => {
            if (item.type === 'ad') {
              return (
                <FullPreviewBannerAd width={width} height={screenHeight} />
              );
            }

            const inputRange = [
              (index - 1) * width,
              index * width,
              (index + 1) * width,
            ];

            const scale = scrollX.interpolate({
              inputRange,
              outputRange: [0.8, 1, 0.8],
              extrapolate: 'clamp',
            });

            const opacity = scrollX.interpolate({
              inputRange,
              outputRange: [0.4, 1, 0.4],
              extrapolate: 'clamp',
            });

            const rotateY = scrollX.interpolate({
              inputRange,
              outputRange: ['25deg', '0deg', '-25deg'],
              extrapolate: 'clamp',
            });

            const borderRadius = scrollX.interpolate({
              inputRange,
              outputRange: [60, 0, 60],
              extrapolate: 'clamp',
            });

            return (
              <TouchableWithoutFeedback onPress={handleDoubleTap}>
                <View style={{ width, height: screenHeight, justifyContent: 'center', alignItems: 'center' }}>
                  <Animated.View 
                    style={{ 
                      width, 
                      height: screenHeight, 
                      transform: [
                        { perspective: 1000 },
                        { scale },
                        { rotateY }
                      ], 
                      opacity,
                      borderRadius,
                      overflow: 'hidden',
                      shadowColor: '#000',
                      shadowOffset: { width: 0, height: 25 },
                      shadowOpacity: 0.8,
                      shadowRadius: 30,
                      elevation: 15,
                    }}
                  >
                    {renderImage(item.uri, index === currentIndex)}
                  </Animated.View>
                </View>
              </TouchableWithoutFeedback>
            );
          }}
        />
      ) : (
        <TouchableWithoutFeedback onPress={handleDoubleTap}>
          <View style={{ width, height: screenHeight, justifyContent: 'center', alignItems: 'center' }}>
            {renderImage(currentImageUri, true)}
          </View>
        </TouchableWithoutFeedback>
      )}

      {/* Global Animated Heart for Double Tap */}
      <Animated.View style={[
        styles.globalHeartContainer,
        {
          opacity: heartOpacity,
          transform: [{ scale: heartScale }]
        }
      ]} pointerEvents="none">
        <View style={styles.glassContainer}>
          <Ionicons name="heart" size={scale(60)} color="#FF2D55" />
        </View>
      </Animated.View>

      {showTutorial && (
        <TouchableOpacity activeOpacity={1} style={styles.tutorialOverlay} onPress={handleDismissTutorial}>
          <View style={styles.tutorialBox}>
            <MaterialCommunityIcons name="gesture-swipe-horizontal" size={scale(50)} color={colors.white} />
            <Text style={styles.tutorialText}>Swipe left or right to change wallpapers</Text>
            <Text style={styles.tutorialSubText}>Tap anywhere to dismiss</Text>
          </View>
        </TouchableOpacity>
      )}

      {/* Dynamic gradients for visibility on white/bright backgrounds */}
      {!isAdActive && (
        <LinearGradient
          colors={['rgba(0,0,0,0.5)', 'transparent']}
          style={styles.topGradient}
          pointerEvents="none"
        />
      )}
      {!isAdActive && (
        <LinearGradient
          colors={['transparent', 'rgba(0,0,0,0.6)']}
          style={styles.bottomGradient}
          pointerEvents="none"
        />
      )}

      <TouchableOpacity activeOpacity={0.65} style={styles.backButton} onPress={() => navigation.goBack()}>
        <View style={styles.iconContainer}>
          <Ionicons name="chevron-back" size={scale(25)} color={colors.white} />
        </View>
      </TouchableOpacity>

      {!isAdActive && !!currentImageUri && ParallaxPreview && wallpaper?.prepareParallaxImage && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ busy: is3D && !parallaxPath, selected: is3D, disabled: isSettingWallpaper }}
          activeOpacity={0.65}
          style={styles.convertButton}
          onPress={toggleParallax}
          disabled={isSettingWallpaper}
        >
          {is3D && !parallaxPath
            ? <ActivityIndicator size="small" color={colors.white} />
            : <MaterialCommunityIcons name={is3D ? "image-outline" : "cube-outline"} size={scale(18)} color={colors.white} />}
          <Text style={styles.convertText}>{is3D ? "Convert Normal" : "Convert 3D"}</Text>
        </TouchableOpacity>
      )}

      {!isAdActive && (
        <TouchableOpacity activeOpacity={0.65} style={styles.heartButton} onPress={toggleLike}>
          <View style={styles.iconContainer}>
            <Ionicons name={isLiked ? "heart" : "heart-outline"} size={scale(25)} color={isLiked ? '#53D7F7' : colors.white} />
          </View>
        </TouchableOpacity>
      )}



      {!isAdActive && (
        <View 
          style={styles.setWallpaperButton}
          onLayout={onButtonContainerLayout}
        >
          {wallpaper && <Animated.View style={{ transform: [{ scale: buttonScale }] }}>
            <View onLayout={onSetWallpaperBtnLayout}>
              <TouchableOpacity
                activeOpacity={0.60}
                onPress={is3D ? () => setWallpaper() : showPopup}
                disabled={isSettingWallpaper || !currentImageUri || (is3D && !parallaxPath)}
              >
                <View style={styles.glassButton}>
                  {isSettingWallpaper ? (
                    <View style={{ flexDirection: "row" }}>
                      <Text style={{ color: colors.white, fontSize: scale(18), fontWeight: 'bold', paddingRight: scale(5) }}>Applying</Text>
                      <ActivityIndicator size="small" color={colors.white} />
                    </View>
                  ) : (
                    <Text style={{ color: colors.white, fontSize: scale(18), fontWeight: 'bold' }}>
                      {is3D ? (parallaxPath ? "Set 3D Wallpaper" : "Preparing 3D…") : "Set Wallpaper"}
                    </Text>
                  )}
                </View>
              </TouchableOpacity>
            </View>
          </Animated.View>}

          <TouchableOpacity activeOpacity={0.60} onPress={downloadImage} disabled={isDownloading}>
            <View style={[styles.glassButton, { marginLeft: scale(10), paddingHorizontal: scale(12) }]}>
              {isDownloading ? (
                <ActivityIndicator size="small" color={colors.white} />
              ) : (
                <MaterialCommunityIcons name="download" size={scale(24)} color={colors.white} />
              )}
            </View>
          </TouchableOpacity>
        </View>
      )}


      <View 
        style={styles.modalOverlay} 
        pointerEvents={isModalOpen ? "auto" : "none"}
      >
        <Animated.View
          style={[
            styles.modalBackdrop,
            { opacity: backdropOpacity },
          ]}
        >
          <TouchableOpacity 
            activeOpacity={1} 
            style={StyleSheet.absoluteFillObject} 
            onPress={hidePopup}
          />
        </Animated.View>

        <View style={styles.modalCenterWrapper} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.glassModalContent,
              {
                opacity: animOpacity,
                transform: [
                  { translateX: animTranslateX },
                  { translateY: animTranslateY },
                  { scaleX: animScaleX },
                  { scaleY: animScaleY },
                ],
              },
            ]}
          >
            <TouchableOpacity activeOpacity={0.85} onPress={() => setWallpaper("home")}>
              <View style={styles.glassModalButton}>
                <View style={styles.buttonContent}>
                  <Text style={styles.glassModalButtonText}>Set as Homescreen</Text>
                </View>
              </View>
            </TouchableOpacity>

            <TouchableOpacity activeOpacity={0.85} onPress={() => setWallpaper("lock")}>
              <View style={styles.glassModalButton}>
                <View style={styles.buttonContent}>
                  <Text style={styles.glassModalButtonText}>Set as Lockscreen</Text>
                </View>
              </View>
            </TouchableOpacity>

            <TouchableOpacity activeOpacity={0.85} onPress={() => setWallpaper("both")}>
              <View style={styles.glassModalButton}>
                <View style={styles.buttonContent}>
                  <Text style={styles.glassModalButtonText}>Set as Both</Text>
                </View>
              </View>
            </TouchableOpacity>

            <TouchableOpacity activeOpacity={0.85} onPress={hidePopup}>
              <View style={[styles.glassModalButton, { backgroundColor: 'rgba(255, 50, 80, 0.3)', borderColor: 'rgba(255, 50, 80, 0.5)' }]}>
                <View style={styles.buttonContent}>
                  <Text style={styles.glassModalButtonText}>Close</Text>
                </View>
              </View>
            </TouchableOpacity>
          </Animated.View>
        </View>
      </View>
      <FlashMessage position="top" />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "black" },
  fullImage: { width: width, height: height },
  tutorialOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
  },
  tutorialBox: {
    alignItems: 'center',
    padding: scale(20),
  },
  tutorialText: {
    color: '#FFF',
    fontSize: scale(18),
    fontWeight: 'bold',
    textAlign: 'center',
    marginTop: scale(15),
  },
  tutorialSubText: {
    color: '#CCC',
    fontSize: scale(14),
    marginTop: scale(10),
  },
  topGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: scale(120),
    zIndex: 1,
  },
  bottomGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: scale(180),
    zIndex: 1,
  },
  globalHeartContainer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 50,
  },
  glassContainer: {
    width: scale(110),
    height: scale(110),
    borderRadius: scale(55), // Perfect circle
    backgroundColor: 'rgba(255, 255, 255, 0.15)', // Frosty translucent white
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.4)', // Shiny glass rim
    justifyContent: 'center',
    alignItems: 'center',
  },
  backButton: { position: "absolute", left: scale(20), top: scale(20) },
  heartButton: { position: "absolute", right: scale(20), top: scale(20) },
  convertButton: {
    position: "absolute",
    alignSelf: "center",
    top: scale(20),
    minHeight: scale(42),
    flexDirection: "row",
    alignItems: "center",
    gap: scale(6),
    paddingHorizontal: scale(12),
    borderRadius: scale(24),
    borderWidth: 0.8,
    borderColor: colors.gray,
    backgroundColor: colors.black_transparant,
  },
  convertText: { color: colors.white, fontSize: scale(13), fontWeight: "700" },
  iconContainer: {
    backgroundColor: colors.black_transparant,
    justifyContent: "center",
    alignItems: "center",
    borderColor: colors.gray,
    borderWidth: 0.8,
    padding: scale(8),
    borderRadius: 50,
  },
  setWallpaperButton: { position: "absolute", bottom: scale(20), flexDirection: "row", alignSelf: "center" },
  glassButton: {
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: scale(16),
    paddingVertical: scale(10),
    borderRadius: 20,
  },
  modalOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 999,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.65)",
  },
  modalCenterWrapper: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
  },
  glassModalContent: {
    backgroundColor: 'rgba(15, 15, 20, 0.75)',
    padding: scale(20),
    borderRadius: 25,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    width: scale(260),
    overflow: 'hidden',
  },
  glassModalButton: {
    paddingVertical: 12,
    width: 220,
    borderRadius: 25,
    alignItems: 'center',
    marginVertical: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  glassModalButtonText: {
    color: '#fff',
    fontSize: scale(16),
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    marginRight: 8,
  },
});

export default FullImageScreen;
