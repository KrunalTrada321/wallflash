import React from 'react';
import { StyleSheet } from 'react-native';
import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import { scale } from 'react-native-size-matters';
import LiveWallpapersScreen from '../Screens/LiveWallpapersScreen';
import TrendingScreen from '../Screens/TrendingScreen';
import { colors } from '../Styling/colors';

const Tabs = createMaterialTopTabNavigator();

export default function TrendingTabs() {
    return (
        <Tabs.Navigator
            initialRouteName="TrendingFestival"
            backBehavior="initialRoute"
            screenOptions={{
                lazy: true,
                swipeEnabled: true,
                tabBarStyle: styles.tabBar,
                tabBarLabelStyle: styles.label,
                tabBarActiveTintColor: colors.flashColor,
                tabBarInactiveTintColor: colors.gray,
                tabBarIndicatorStyle: styles.indicator,
            }}
        >
            <Tabs.Screen
                name="TrendingFestival"
                component={TrendingScreen}
                options={{ title: 'Trending Festival' }}
            />
            <Tabs.Screen
                name="LiveWallpapers"
                component={LiveWallpapersScreen}
                options={{ title: 'Live Wallpapers' }}
            />
        </Tabs.Navigator>
    );
}

const styles = StyleSheet.create({
    tabBar: {
        backgroundColor: colors.primary,
    },
    indicator: {
        backgroundColor: colors.flashColor,
        height: scale(2),
    },
    label: {
        fontSize: scale(13),
        fontWeight: '700',
    },
});
