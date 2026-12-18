import React, {useCallback, useState} from 'react';
import {ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {TestIds} from 'react-native-google-mobile-ads';
import Ionicons from 'react-native-vector-icons/Ionicons';
import LinearGradient from 'react-native-linear-gradient';
import {scale} from 'react-native-size-matters';
import config from '../../app.json';
import {colors} from '../Styling/colors';
import {useLiveWallpaper, wallpaper} from '../Utils/Wallpaper';
import {useRewardedAction} from '../Utils/useRewardedAction';

const rewardedUnit = __DEV__ ? TestIds.REWARDED : config.openCity.rewardedAdUnitId;
const steps = [
    {icon: 'download-outline', title: 'Download a video', detail: 'Save a wallpaper video from the web to your phone. MP4 is a good choice.'},
    {icon: 'play-circle-outline', title: 'Watch one ad', detail: 'Complete a rewarded ad to unlock one wallpaper setup.'},
    {icon: 'phone-portrait-outline', title: 'Choose and set your wallpaper', detail: 'Pick your video from Downloads or Gallery. In the Android preview, tap Set wallpaper.'},
];

export default function LiveWallpapersScreen() {
    const focused = useIsFocused();
    const [unlocked, setUnlocked] = useState(false);
    const {settingLiveWallpaper, setLiveWallpaper} = useLiveWallpaper();

    const chooseWallpaper = useCallback(async () => {
        if (await setLiveWallpaper()) setUnlocked(false);
    }, [setLiveWallpaper]);
    const onReward = useCallback(() => {
        setUnlocked(true);
        void chooseWallpaper();
    }, [chooseWallpaper]);
    const {status, watch} = useRewardedAction(rewardedUnit, focused && Boolean(wallpaper) && !unlocked, onReward, true);

    const busy = settingLiveWallpaper || !unlocked && (status === 'loading' || status === 'playing');
    const disabled = !wallpaper || busy || !unlocked && status === 'unavailable';
    const title = settingLiveWallpaper ? 'Preparing wallpaper…' : unlocked ? 'Choose video' :
        status === 'loading' ? 'Loading ad…' : status === 'playing' ? 'Watching ad…' :
        status === 'retry' ? 'Reload ad' : 'Watch ad & choose video';
    const message = !wallpaper ? 'Video wallpapers are available on Android.' :
        status === 'retry' && !unlocked ? 'An ad must be completed before opening the video picker.' :
        status === 'unavailable' && !unlocked ? 'The rewarded ad is currently unavailable.' : null;

    return (
        <LinearGradient colors={['#F7F6FF', '#E5E6FA']} style={styles.screen}>
            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.content}>
                    <Text accessibilityRole="header" style={styles.heading}>Set a video wallpaper</Text>
                    <View style={styles.steps}>
                        {steps.map((step, index) => (
                            <View style={styles.step} key={step.icon}>
                                <View style={styles.stepRail} accessible={false}>
                                    <View style={styles.stepIcon}>
                                        <Ionicons name={step.icon} size={scale(19)} color="#49398C" />
                                    </View>
                                    {index < steps.length - 1 && <View style={styles.connector} />}
                                </View>
                                <View style={[styles.copy, index < steps.length - 1 && styles.stepSpacing]}>
                                    <Text style={styles.stepTitle}>{step.title}</Text>
                                    <Text style={styles.detail}>{step.detail}</Text>
                                </View>
                            </View>
                        ))}
                    </View>
                    <View style={styles.actions}>
                        <Pressable accessibilityRole="button" accessibilityState={{busy, disabled}}
                            disabled={disabled} onPress={unlocked ? chooseWallpaper : watch}
                            style={({pressed}) => [styles.button, pressed && styles.pressed, disabled && styles.disabled]}>
                            <LinearGradient colors={['#292050', '#211A3D']} start={{x: 0, y: 0}} end={{x: 1, y: 1}}
                                style={styles.buttonContent}>
                                {busy ? <ActivityIndicator size="small" color="#ABF0F5" /> :
                                    <Ionicons name={unlocked ? 'videocam-outline' : 'play-circle-outline'}
                                        size={scale(23)} color="#ABF0F5" />}
                                <Text style={styles.label}>{title}</Text>
                                {!busy && <Ionicons name="arrow-forward" size={scale(18)} color="#DCD6FF" />}
                            </LinearGradient>
                        </Pressable>
                        {!!message && <Text accessibilityLiveRegion="polite" style={styles.status}>{message}</Text>}
                    </View>
                </View>
            </ScrollView>
        </LinearGradient>
    );
}

const styles = StyleSheet.create({
    screen: {flex: 1, backgroundColor: colors.background},
    container: {flexGrow: 1, alignItems: 'center', paddingHorizontal: scale(24), paddingTop: scale(32), paddingBottom: scale(24)},
    content: {width: '100%', maxWidth: 460},
    heading: {color: '#21193D', fontSize: scale(34), lineHeight: scale(39), fontWeight: '800', letterSpacing: -0.8, maxWidth: 300},
    steps: {marginTop: scale(28), marginBottom: scale(24)},
    step: {flexDirection: 'row', gap: scale(15)},
    stepRail: {alignItems: 'center', width: scale(40)},
    stepIcon: {width: scale(40), height: scale(40), alignItems: 'center', justifyContent: 'center',
        borderRadius: scale(20), backgroundColor: '#DDD7F7', borderWidth: 1, borderColor: '#CDC4ED'},
    connector: {flex: 1, width: 1, backgroundColor: '#C9BFE8'},
    copy: {flex: 1, paddingTop: scale(2)},
    stepSpacing: {paddingBottom: scale(23)},
    stepTitle: {color: '#241C3C', fontSize: scale(15), fontWeight: '800'},
    detail: {color: '#514966', fontSize: scale(13), lineHeight: scale(19), marginTop: scale(4)},
    actions: {paddingTop: scale(18), borderTopWidth: 1, borderColor: '#D1CBE9'},
    status: {color: '#514966', fontSize: scale(12), lineHeight: scale(17), marginTop: scale(11)},
    button: {borderRadius: scale(15), backgroundColor: '#292050'},
    buttonContent: {flexDirection: 'row', alignItems: 'center', gap: scale(11), minHeight: scale(56),
        paddingHorizontal: scale(16), paddingVertical: scale(12), borderRadius: scale(15)},
    pressed: {opacity: 0.84},
    disabled: {opacity: 0.65},
    label: {color: colors.white, fontSize: scale(15), fontWeight: '700', flex: 1},
});
