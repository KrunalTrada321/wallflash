import React from 'react';
import { Platform } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import MyDrawer from './Drawer';
import FullImageScreen from '../Screens/FullImageScreen';
import CategoryImages from '../Screens/CategoryImages';
import FavoritesScreen from '../Screens/FavoritesScreen';
import AboutScreen from '../Screens/AboutScreen';
import TermsPrivacy from '../Screens/TermsPrivacy';
import LeadScreen from '../Screens/LeadScreen';
import FullVideoScreen from '../Screens/FullVideoScreen';
import PrimeImages from '../Screens/PrimeImages';
import SeasonalImages from '../Screens/SeasonalImages';
import PrimeCategories from '../Screens/PrimeCategories';
import TwinsConnect from '../Screens/games/TwinsConnect';

const Stack = createNativeStackNavigator();

const StackNav = () => (
    <Stack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
        <Stack.Screen name="Drawer" component={MyDrawer} />
        <Stack.Screen name="FullImageScreen" component={FullImageScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="CategoryImages" component={CategoryImages} />
        <Stack.Screen name="PrimeImages" component={PrimeImages} />
        <Stack.Screen name="PrimeCategories" component={PrimeCategories} />
        <Stack.Screen name="FavoritesScreen" component={FavoritesScreen} />
        <Stack.Screen name="AboutScreen" component={AboutScreen} />
        <Stack.Screen name="TermsPrivacy" component={TermsPrivacy} />
        <Stack.Screen name="LeadScreen" component={LeadScreen} />
        <Stack.Screen name="FullVideo" component={FullVideoScreen} options={{ animation: 'fade' }} />
        <Stack.Screen name="SeasonalImages" component={SeasonalImages} options={{ animation: 'fade' }} />
        <Stack.Screen name="TwinsConnect" component={TwinsConnect} options={{ animation: 'fade' }} />
        {Platform.OS === 'android' && (
            <Stack.Screen
                name="JungleRunGame"
                getComponent={() => require('../Screens/games/JungleRunGame').default}
                options={{ animation: 'fade', orientation: 'portrait', gestureEnabled: false, contentStyle: { backgroundColor: '#102a21' } }}
            />
        )}
        {Platform.OS === 'android' && (
            <Stack.Screen
                name="OpenCityGame"
                getComponent={() => require('../Screens/games/OpenCityGame').default}
                options={{ animation: 'none', gestureEnabled: false, contentStyle: { backgroundColor: '#132023' } }}
            />
        )}
    </Stack.Navigator>
);

export default StackNav;
