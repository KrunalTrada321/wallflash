import React, {memo, useMemo} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {runOnJS, useAnimatedStyle, type SharedValue} from 'react-native-reanimated';
import Ionicons from 'react-native-vector-icons/Ionicons';
import type {VehicleMode} from './campaign';

const STICK_SIZE = 106;
const STICK_TRAVEL = 35;

type ControlsProps = {
  joystick: SharedValue<{x: number; y: number}>;
  jumpGesture: ReturnType<typeof Gesture.Pan>;
  autoRun: SharedValue<boolean>;
  stopAutoRun: () => void;
  orbit: SharedValue<number>;
  pitch: SharedValue<number>;
  throttle: SharedValue<number>;
  brake: SharedValue<number>;
  steerLeft: SharedValue<number>;
  steerRight: SharedValue<number>;
  climb: SharedValue<number>;
  activateNitro: () => void;
  nitroSeconds: number;
  nitro: number;
  nitroReady: boolean;
  descend: SharedValue<number>;
  walking: boolean;
  vehicleMode: VehicleMode;
};

type DriveControl = 'left' | 'right' | 'brake' | 'gas' | 'climb' | 'descend';
const controlIcons = {left: 'chevron-back', right: 'chevron-forward', brake: 'stop-circle-outline', gas: 'speedometer-outline',
  climb: 'arrow-up', descend: 'arrow-down'};
const controlLabels = {left: 'Steer left', right: 'Steer right', brake: 'Brake or reverse', gas: 'Accelerate',
  climb: 'Climb', descend: 'Descend'};
const captions: Partial<Record<DriveControl, string>> = {
  gas: 'Go', brake: 'Brake', climb: 'Rise', descend: 'Down',
};

function DriveButton({control, value}: {control: DriveControl; value: SharedValue<number>}) {
  const gesture = useMemo(() => Gesture.Pan()
    .minDistance(0)
    .maxPointers(1)
    .shouldCancelWhenOutside(false)
    .onBegin(() => { value.value = 1; })
    .onFinalize(() => { value.value = 0; }), [value]);
  const pressed = useAnimatedStyle(() => ({
    opacity: value.value ? 0.72 : 1,
    transform: [{scale: value.value ? 0.94 : 1}],
  }), [value]);
  const darkText = control === 'gas' || control === 'climb';
  const label = captions[control];

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityLabel={controlLabels[control]}
        style={[styles.pedal, control === 'gas' ? styles.gas : darkText ? styles.nitro : styles.brake, (control === 'left' || control === 'right') && styles.steering, pressed]}>
        <Ionicons name={controlIcons[control]} size={24} color={darkText ? '#152622' : '#f8f6ed'} />
        {label && <Text style={[styles.pedalLabel, !darkText && styles.brakeLabel]}>{label}</Text>}
      </Animated.View>
    </GestureDetector>
  );
}

function GameControls({joystick, jumpGesture, autoRun, stopAutoRun, orbit, pitch, throttle, brake, steerLeft, steerRight, climb, descend, walking, vehicleMode,
  activateNitro, nitroSeconds, nitroReady, nitro}: ControlsProps) {
  const move = useMemo(() => Gesture.Pan()
    .minDistance(0)
    .simultaneousWithExternalGesture(jumpGesture)
    .onBegin(() => {
      if (autoRun.value) { autoRun.value = false; runOnJS(stopAutoRun)(); }
    })
    .onUpdate(({x, y}) => {
      const dx = x - STICK_SIZE / 2;
      const dy = STICK_SIZE / 2 - y;
      const distance = Math.hypot(dx, dy);
      const amount = Math.min(1, Math.max(0, (distance - 6) / (STICK_TRAVEL - 6)));
      joystick.value = distance > 0 ? {x: dx / distance * amount, y: dy / distance * amount} : {x: 0, y: 0};
    })
    .onFinalize(() => { joystick.value = {x: 0, y: 0}; }), [joystick, jumpGesture, autoRun, stopAutoRun]);
  const look = useMemo(() => Gesture.Pan()
    .minDistance(4)
    .maxPointers(1)
    .simultaneousWithExternalGesture(jumpGesture)
    .onChange(({changeX, changeY}) => {
      const angle = orbit.value - changeX * 0.008;
      orbit.value = Math.atan2(Math.sin(angle), Math.cos(angle));
      pitch.value = Math.max(-1.03, Math.min(0.96, pitch.value - changeY * 0.009));
    }), [orbit, pitch, jumpGesture]);
  const viewGestures = useMemo(() => Gesture.Race(look, Gesture.Tap()
    .numberOfTaps(2)
    .onEnd((_, success) => {
      if (success) {
        orbit.value = 0;
        pitch.value = 0;
      }
    })), [look, orbit, pitch]);
  const knob = useAnimatedStyle(() => {
    const {x, y} = joystick.value;
    return {
      borderColor: x * x + y * y > 0.88 ? '#a1f8da' : '#81b4bd',
      transform: [{translateX: x * STICK_TRAVEL}, {translateY: -y * STICK_TRAVEL}],
    };
  }, [joystick]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {walking && (
        <GestureDetector gesture={viewGestures}>
          <View collapsable={false} style={StyleSheet.absoluteFill} />
        </GestureDetector>
      )}
      <View style={styles.bottom} pointerEvents="box-none">
        {walking ? (
          <GestureDetector gesture={move}>
            <View collapsable={false} accessible accessibilityLabel="Movement joystick. Push fully to sprint." style={styles.stick}>
              <View style={styles.stickGuide} pointerEvents="none" />
              <Animated.View style={[styles.knob, knob]} pointerEvents="none">
                <Ionicons name="walk" size={21} color="#d6ebe4" />
              </Animated.View>
            </View>
          </GestureDetector>
        ) : (
          <>
            <View style={[styles.pedals, styles.steeringRow]}>
              <DriveButton control="left" value={steerLeft} />
              <DriveButton control="right" value={steerRight} />
            </View>
            <View style={styles.driveActions} pointerEvents="box-none">
              {vehicleMode === 'road' && (
                <Pressable accessibilityRole="button" accessibilityLabel={nitroSeconds > 0 ? 'Nitro active' :
                  nitroReady ? 'Start eight-second nitro boost' : 'Nitro recharging'}
                  disabled={!nitroReady} onPress={activateNitro}
                  style={({pressed}) => [styles.boostButton, nitroSeconds > 0 && styles.nitroOn,
                    !nitroReady && nitroSeconds === 0 && styles.nitroCharging, pressed && styles.nitroPressed]}>
                  <Ionicons name="flash" size={21} color="#162725" />
                  <View style={styles.boostContent}>
                    <Text style={styles.pedalLabel}>{nitroSeconds > 0 ? `Nitro ${nitroSeconds}s` : nitroReady ? 'Nitro ready' : 'Recharging'}</Text>
                    <View style={styles.boostTrack}><View style={[styles.boostFill, {width: `${Math.max(0, Math.min(1, nitro)) * 100}%`}]} /></View>
                  </View>
                </Pressable>
              )}
              <View style={styles.pedals}>
                {vehicleMode === 'air' && <DriveButton control="descend" value={descend} />}
                {vehicleMode === 'air' && <DriveButton control="climb" value={climb} />}
                <DriveButton control="brake" value={brake} />
                <DriveButton control="gas" value={throttle} />
              </View>
            </View>
          </>
        )}
      </View>
    </View>
  );
}

export default memo(GameControls);

const styles = StyleSheet.create({
  bottom: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  stick: {
    width: STICK_SIZE,
    height: STICK_SIZE,
    borderRadius: STICK_SIZE / 2,
    backgroundColor: '#142c36aa',
    borderColor: '#83c9d091',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickGuide: {
    position: 'absolute',
    width: 72,
    height: 72,
    borderRadius: 36,
    borderColor: '#9de5eb40',
    borderWidth: 1,
  },
  knob: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#2b5661',
    borderColor: '#a4dae1',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pedals: {flexDirection: 'row', gap: 9, alignItems: 'flex-end'},
  steeringRow: {marginBottom: 12},
  driveActions: {alignItems: 'flex-end', gap: 16},
  boostButton: {width: 148, minHeight: 46, paddingHorizontal: 13, borderRadius: 24, backgroundColor: '#ffd48f',
    flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderColor: '#ffedc2'},
  boostContent: {flex: 1, gap: 4},
  boostTrack: {height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: '#725b4c55'},
  boostFill: {height: '100%', backgroundColor: '#315c51'},
  steering: {width: 66},
  pedal: {
    width: 70,
    height: 70,
    paddingHorizontal: 8,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  brake: {backgroundColor: '#18333de9', borderWidth: 1, borderColor: '#84bdc987'},
  gas: {backgroundColor: '#9ef3d2'},
  nitro: {backgroundColor: '#ffd48f'},
  nitroOn: {backgroundColor: '#a1f5ff', borderColor: '#eaffff', borderWidth: 2},
  nitroCharging: {opacity: 0.5},
  nitroPressed: {opacity: 0.75},
  pedalLabel: {color: '#221425', fontSize: 10, fontWeight: '900', letterSpacing: 0.55, textTransform: 'uppercase'},
  brakeLabel: {color: '#f8f6ed'},
});
