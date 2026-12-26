import React, {useCallback, useState} from 'react';
import {ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import LinearGradient from 'react-native-linear-gradient';
import {scale} from 'react-native-size-matters';
import {colors} from '../Styling/colors';
import {useLiveWallpaper, wallpaper} from '../Utils/Wallpaper';
import {useRewardedAction} from '../Utils/useRewardedAction';

const REWARDED_AD_UNIT_ID = 'ca-app-pub-7105708210867722/6181117151';

const steps = [
    {icon: 'download-outline', title: 'Save a video to your phone', detail: 'Use a video you own or have permission to download. MP4 is a good choice.'},
    {icon: 'phone-portrait-outline', title: 'Choose and set your wallpaper', detail: 'Pick your video from Downloads or Gallery. In the Android preview, tap Set wallpaper.'},
];

export default function CustomLiveWallpaperScreen() {
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const {settingLiveWallpaper, setLiveWallpaper} = useLiveWallpaper();
    const [unlocked, setUnlocked] = useState(false);

    const onRewardEarned = useCallback(() => {
        setUnlocked(true);
        setLiveWallpaper();
    }, [setLiveWallpaper]);

    const {status, watch} = useRewardedAction(
        REWARDED_AD_UNIT_ID,
        Boolean(wallpaper) && !unlocked,
        onRewardEarned,
        true,
    );

    const busy = settingLiveWallpaper || (!unlocked && (status === 'loading' || status === 'playing'));
    const disabled = !wallpaper || busy;

    const handlePress = () => {
        if (unlocked || status === 'unavailable') {
            setLiveWallpaper();
        } else {
            watch();
        }
    };

    const buttonLabel = settingLiveWallpaper
        ? 'Preparing wallpaper…'
        : unlocked || status === 'unavailable'
            ? 'Choose video'
            : status === 'loading'
                ? 'Preparing ad…'
                : status === 'playing'
                    ? 'Watching ad…'
                    : status === 'retry'
                        ? 'Ad unavailable · Tap to retry'
                        : 'Watch ad to choose video';

    return (
        <LinearGradient colors={['#F7F6FF', '#E5E6FA']} style={styles.screen}>
            <ScrollView contentContainerStyle={[styles.container, {
                paddingTop: insets.top + scale(12),
                paddingBottom: insets.bottom + scale(24),
            }]}>
                <View style={styles.content}>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Back to Live Wallpapers"
                        onPress={() => navigation.goBack()}
                        hitSlop={8}
                        style={styles.back}>
                        <Ionicons name="chevron-back" size={scale(23)} color="#21193D" />
                    </Pressable>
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
                            disabled={disabled} onPress={handlePress}
                            style={({pressed}) => [styles.button, pressed && styles.pressed, disabled && styles.disabled]}>
                            <LinearGradient colors={['#292050', '#211A3D']} start={{x: 0, y: 0}} end={{x: 1, y: 1}}
                                style={styles.buttonContent}>
                                {busy ? <ActivityIndicator size="small" color="#ABF0F5" /> :
                                    <Ionicons name={unlocked || status === 'unavailable' ? 'videocam-outline' : 'play-circle-outline'}
                                        size={scale(23)} color="#ABF0F5" />}
                                <Text style={styles.label}>{buttonLabel}</Text>
                                {!busy && <Ionicons name="arrow-forward" size={scale(18)} color="#DCD6FF" />}
                            </LinearGradient>
                        </Pressable>
                        {!unlocked && status === 'ready' && (
                            <Text style={styles.status}>Watch a short rewarded ad to unlock choosing a video from your device.</Text>
                        )}
                        {!wallpaper && (
                            <Text style={styles.status}>Video wallpapers are available on Android.</Text>
                        )}
                    </View>
                </View>
            </ScrollView>
        </LinearGradient>
    );
}

const styles = StyleSheet.create({
    screen: {flex: 1, backgroundColor: colors.background},
    container: {flexGrow: 1, alignItems: 'center', paddingHorizontal: scale(24)},
    content: {width: '100%', maxWidth: 460},
    back: {width: scale(40), height: scale(40), justifyContent: 'center', marginBottom: scale(16)},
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
