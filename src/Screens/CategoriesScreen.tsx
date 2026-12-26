import React from 'react';
import { View, FlatList, Image, TouchableOpacity, StyleSheet } from 'react-native';
import { scale } from 'react-native-size-matters';
import { colors } from '../Styling/colors';
import { useNavigation } from '@react-navigation/native';
import SqareAd from '../Components/SqareAd';
import { useCategoryInterstitialAd } from '../Components/Useinterstitialad';

interface CategoryItem {
  id: string;
  name: string;
  image: any;
}

const categories: CategoryItem[] = [ 
  { id: '1', name: 'God', image: require('../assets/category/God.jpg') },
  { id: '2', name: 'Cars', image: require('../assets/category/Cars.jpg') },
  { id: '3', name: 'Anime', image: require('../assets/category/Anime.jpg') },
  { id: '4', name: 'Dark', image: require('../assets/category/Dark.jpg') },
  { id: '5', name: 'Girls', image: require('../assets/category/Girls.jpg') },
  { id: '6', name: 'Men', image: require('../assets/category/Men.jpg') },
  { id: '7', name: 'Nature', image: require('../assets/category/Nature.jpg') },
  { id: '8', name: 'Quotes', image: require('../assets/category/Quotes.jpg') },
  { id: '9', name: 'Stock', image: require('../assets/category/Stock.jpg') },
  { id: '10', name: 'Superheroes', image: require('../assets/category/Superheroes.jpg') },
];  

const CategoriesScreen = () => {
  const navigation = useNavigation<any>();
  const {showNaturalAd} = useCategoryInterstitialAd();

  const handleCategoryPress = (categoryName: string) => {
    showNaturalAd(() => {
      navigation.navigate('CategoryImages', { categoryName });
    });
  };

  const renderItem = ({ item, index }: { item: CategoryItem; index: number }) => {
    return (
      <View>
        <TouchableOpacity
          activeOpacity={0.8}
          style={styles.itemContainer}
          onPress={() => handleCategoryPress(item.name)}
        >
          <Image resizeMode="contain" source={item.image} style={styles.image} />
        </TouchableOpacity>
        {index === 4 && <SqareAd />}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={categories}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        keyExtractor={item => item.id}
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
});

export default CategoriesScreen;
