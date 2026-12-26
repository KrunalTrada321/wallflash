import React from 'react';
import { View, FlatList, Image, TouchableOpacity, StyleSheet, Text, type ImageSourcePropType } from 'react-native';
import { scale } from 'react-native-size-matters';
import { colors } from '../Styling/colors';
import { useNavigation } from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';
import {PREMIUM_WALLPAPER_COLLECTIONS, type PremiumWallpaperCollection} from '../API/ApiHelper';
import SqareAd from '../Components/SqareAd';
import {useCategoryInterstitialAd} from '../Components/Useinterstitialad';

const categoryCovers: Record<PremiumWallpaperCollection, ImageSourcePropType> = {
  PrimeGod: require('../assets/category/God.jpg'),
  PrimeCars: require('../assets/category/Cars.jpg'),
  PrimeAnime: require('../assets/category/Anime.jpg'),
  PrimeDark: require('../assets/category/Dark.jpg'),
  PrimeGirls: require('../assets/category/Girls.jpg'),
  PrimeMen: require('../assets/category/Men.jpg'),
  PrimeNature: require('../assets/category/Nature.jpg'),
  PrimeQuotes: require('../assets/category/Quotes.jpg'),
  PrimeStock: require('../assets/category/Stock.jpg'),
  PrimeSuperheroes: require('../assets/category/Superheroes.jpg'),
};

const PrimeCategories = () => {
  const navigation = useNavigation<any>();
  const {showNaturalAd} = useCategoryInterstitialAd();

  const handleCategoryPress = (categoryName: string, title: string) => {
    showNaturalAd(() => {
      navigation.navigate('PrimeImages', { categoryName, title });
    });
  };

  const renderItem = ({ item: categoryName, index }: { item: PremiumWallpaperCollection; index: number }) => {
    const title = categoryName.slice('Prime'.length);
    return (
      <View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Premium ${title}`}
          activeOpacity={0.8}
          style={styles.itemContainer}
          onPress={() => handleCategoryPress(categoryName, title)}
        >
          <Image resizeMode="contain" source={categoryCovers[categoryName]} style={styles.image} />
        </TouchableOpacity>
        {index === 4 && <SqareAd />}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={PREMIUM_WALLPAPER_COLLECTIONS}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        keyExtractor={item => item}
        ListHeaderComponent={() => (
          <LinearGradient
            colors={['#FF0844', '#FF5F6D']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{
              padding: scale(15),
              borderRadius: scale(16),
              marginBottom: scale(10),
              alignItems: 'center',
            }}
          >
            <Text style={{ fontSize: scale(18), fontWeight: 'bold', color: colors.white }}>
              👑 Premium Wallpapers
            </Text>
            <Text style={{ fontSize: scale(13), color: '#F5F5F5', marginTop: scale(4) }}>
              Exclusive collection just for you
            </Text>
          </LinearGradient>
        )}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    padding: scale(10),
  },
  itemContainer: {
    marginVertical: scale(6),
    alignItems: 'center',
    overflow: 'hidden',
    borderRadius: 20,
  },
  image: {
    height: scale(200),
    borderRadius: scale(20),
  },
  banner: {
    padding: scale(15),
    backgroundColor: colors.flashColor,
    borderRadius: scale(16),
    marginBottom: scale(10),
    alignItems: 'center',
  },
  bannerText: {
    fontSize: scale(18),
    fontWeight: 'bold',
    color: colors.white,
  },
  subText: {
    fontSize: scale(13),
    color: colors.white,
    marginTop: scale(4),
  },
});

export default PrimeCategories;
