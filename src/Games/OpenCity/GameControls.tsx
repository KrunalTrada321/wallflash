import React, {memo, useMemo} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {useAnimatedStyle, type SharedValue} from 'react-native-reanimated';
import Ionicons from 'react-native-vector-icons/Ionicons';

const STICK_SIZE = 106;
const STICK_TRAVEL = 35;

type ControlsProps = {
  joystick: SharedValue<{x: number; y: number}>;
  orbit: SharedValue<number>;
  pitch: SharedValue<number>;
  throttle: SharedValue<number>;
  brake: SharedValue<number>;
  steerLeft: SharedValue<number>;
  steerRight: SharedValue<number>;
  nitro: SharedValue<number>;
  walking: boolean;
};

type DriveControl = 'left' | 'right' | 'brake' | 'gas' | 'nitro';
const controlIcons = {left: 'chevron-back', right: 'chevron-forward', brake: 'remove', gas: 'chevron-up', nitro: 'flash'};
const controlLabels = {left: 'Steer left', right: 'Steer right', brake: 'Brake or reverse', gas: 'Accelerate', nitro: 'Nitro boost'};

function DriveButton({control, value}: {control: DriveControl; value: SharedValue<number>}) {
  const gesture = useMemo(() => Gesture.LongPress()
    .minDuration(0)
    .maxDistance(120)
    .shouldCancelWhenOutside(false)
    .onStart(() => { value.value = 1; })
    .onFinalize(() => { value.value = 0; }), [value]);
  const pressed = useAnimatedStyle(() => ({
    opacity: value.value ? 0.72 : 1,
    transform: [{scale: value.value ? 0.94 : 1}],
  }), [value]);
  const darkText = control === 'gas' || control === 'nitro';
  const label = control === 'gas' ? 'Gas' : control === 'brake' ? 'Brake' : control === 'nitro' ? 'Nitro' : null;

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityLabel={controlLabels[control]}
        style={[styles.pedal, control === 'gas' ? styles.gas : control === 'nitro' ? styles.nitro : styles.brake, pressed]}>
        <Ionicons name={controlIcons[control]} size={24} color={darkText ? '#152622' : '#f8f6ed'} />
        {label && <Text style={[styles.pedalLabel, !darkText && styles.brakeLabel]}>{label}</Text>}
      </Animated.View>
    </GestureDetector>
  );
}

function GameControls({joystick, orbit, pitch, throttle, brake, steerLeft, steerRight, nitro, walking}: ControlsProps) {
  const move = useMemo(() => Gesture.Pan()
    .minDistance(0)
    .maxPointers(1)
    .onUpdate(({x, y}) => {
      const dx = x - STICK_SIZE / 2;
      const dy = STICK_SIZE / 2 - y;
      const distance = Math.hypot(dx, dy);
      const amount = Math.min(1, Math.max(0, (distance - 6) / (STICK_TRAVEL - 6)));
      joystick.value = distance > 0 ? {x: dx / distance * amount, y: dy / distance * amount} : {x: 0, y: 0};
    })
    .onFinalize(() => { joystick.value = {x: 0, y: 0}; }), [joystick]);
  const look = useMemo(() => Gesture.Pan()
    .minDistance(4)
    .maxPointers(1)
    .onChange(({changeX, changeY}) => {
      const angle = orbit.value - changeX * 0.008;
      orbit.value = Math.atan2(Math.sin(angle), Math.cos(angle));
      pitch.value = Math.max(-1.03, Math.min(0.96, pitch.value + changeY * 0.009));
    }), [orbit, pitch]);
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
      borderColor: x * x + y * y > 0.88 ? '#8ce9e3' : '#e7b8e9',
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
            <View style={styles.pedals}>
              <DriveButton control="left" value={steerLeft} />
              <DriveButton control="right" value={steerRight} />
            </View>
            <View style={styles.pedals}>
              <DriveButton control="nitro" value={nitro} />
              <DriveButton control="brake" value={brake} />
              <DriveButton control="gas" value={throttle} />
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
    backgroundColor: '#23182cbc',
    borderColor: '#d59ed387',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickGuide: {
    position: 'absolute',
    width: 72,
    height: 72,
    borderRadius: 36,
    borderColor: '#eec0ec42',
    borderWidth: 1,
  },
  knob: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#553a60',
    borderColor: '#e7b8e9',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pedals: {flexDirection: 'row', gap: 9, alignItems: 'flex-end'},
  pedal: {
    minWidth: 58,
    height: 64,
    paddingHorizontal: 8,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  brake: {backgroundColor: '#241831e9', borderWidth: 1, borderColor: '#dcadd978'},
  gas: {backgroundColor: '#8ce9e3', height: 82},
  nitro: {backgroundColor: '#ff9ecb'},
  pedalLabel: {color: '#221425', fontSize: 10, fontWeight: '900', letterSpacing: 0.55, textTransform: 'uppercase'},
  brakeLabel: {color: '#f8f6ed'},
});
