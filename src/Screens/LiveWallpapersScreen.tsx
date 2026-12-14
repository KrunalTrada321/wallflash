import React from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import LinearGradient from 'react-native-linear-gradient';
import { scale } from 'react-native-size-matters';
import { colors } from '../Styling/colors';
import { useLiveWallpaper, wallpaper } from '../Utils/Wallpaper';

export default function LiveWallpapersScreen() {
    const { settingLiveWallpaper, setLiveWallpaper } = useLiveWallpaper();

    const chooseWallpaper = () => {
        if (wallpaper) {
            void setLiveWallpaper();
        } else {
            Alert.alert('Live wallpapers are available on Android');
        }
    };

    return (
        <View style={styles.container}>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel="Choose Live Wallpaper from Gallery"
                accessibilityState={{ busy: settingLiveWallpaper, disabled: settingLiveWallpaper }}
                disabled={settingLiveWallpaper}
                onPress={chooseWallpaper}
                style={({ pressed }) => [styles.button, pressed && styles.pressed, settingLiveWallpaper && styles.busy]}
            >
                <LinearGradient
                    colors={['#123747', '#19304A', '#222440']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.buttonContent}
                >
                    <View style={styles.iconTile}>
                        {settingLiveWallpaper ? (
                            <ActivityIndicator size="small" color="#103743" />
                        ) : (
                            <Ionicons name="videocam-outline" size={scale(23)} color="#103743" />
                        )}
                    </View>
                    <View style={styles.copy}>
                        <Text style={styles.label}>Choose Live Wallpaper</Text>
                        <Text style={styles.subtitle}>{settingLiveWallpaper ? 'Preparing wallpaper…' : 'From your gallery'}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={scale(18)} color="#9CE7F5" />
                </LinearGradient>
            </Pressable>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: scale(20),
        backgroundColor: colors.background,
    },
    button: {
        width: '100%',
        maxWidth: 410,
        borderRadius: scale(22),
        backgroundColor: '#19304A',
        elevation: 5,
        shadowColor: '#142540',
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: 0.2,
        shadowRadius: 12,
    },
    buttonContent: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(12),
        minHeight: scale(76),
        paddingHorizontal: scale(14),
        paddingVertical: scale(13),
        borderRadius: scale(22),
        borderWidth: 1,
        borderColor: '#487684',
    },
    pressed: { opacity: 0.84, transform: [{ scale: 0.98 }] },
    busy: { opacity: 0.76 },
    iconTile: {
        width: scale(44),
        height: scale(44),
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: scale(14),
        backgroundColor: '#A0ECF4',
    },
    copy: { flex: 1 },
    label: {
        color: colors.white,
        fontSize: scale(15),
        fontWeight: '700',
    },
    subtitle: {
        color: '#C3D7EA',
        fontSize: scale(12),
        marginTop: scale(3),
    },
});
