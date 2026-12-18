import React, {useEffect, useRef} from 'react';
import {Animated, StyleSheet, Text, View} from 'react-native';
import Svg, {Circle, Line, Path, Text as SvgText} from 'react-native-svg';

const WIDTH = 192;
const CENTER_X = WIDTH / 2;
const CENTER_Y = 96;
const MAX_SPEED = 400;
const ticks = Array.from({length: 21}, (_, index) => {
  const angle = Math.PI - index * Math.PI / 20;
  const major = index % 5 === 0;
  const point = (radius: number) => ({
    x: CENTER_X + Math.cos(angle) * radius,
    y: CENTER_Y - Math.sin(angle) * radius,
  });
  return {outer: point(87), inner: point(major ? 76 : 81), label: point(63), major, speed: index * 20};
});

export function BikeHud({speed}: {speed: number}) {
  const needle = useRef(new Animated.Value(0)).current;
  const kmh = Math.round(Math.abs(speed) * 3.6);
  useEffect(() => {
    const motion = Animated.timing(needle, {toValue: Math.min(MAX_SPEED, kmh), duration: 150, useNativeDriver: true});
    motion.start();
    return () => motion.stop();
  }, [kmh, needle]);

  return (
    <View style={styles.dial} accessible accessibilityLabel={kmh + ' kilometers per hour'}>
      <Svg width={WIDTH} height={106}>
        <Path d="M 3 96 A 93 93 0 0 1 189 96 L 3 96 Z" fill="#12151ce8" stroke="#bfc6d2" strokeWidth={1.5} />
        <Path d="M 163 38 A 88 88 0 0 1 184 96" stroke="#ef334b" strokeWidth={3} fill="none" />
        {ticks.map(({outer, inner, label, major, speed: mark}) => (
          <React.Fragment key={mark}>
            <Line x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y}
              stroke={mark >= 320 ? '#ff6375' : '#e8edf5'} strokeWidth={major ? 2 : 1} />
            {major && <SvgText x={label.x} y={label.y + (mark === 0 || mark === 400 ? -8 : 4)}
              fill="#f5f7ff" fontSize={11} fontWeight="bold" textAnchor="middle">{mark}</SvgText>}
          </React.Fragment>
        ))}
        <Circle cx={CENTER_X} cy={CENTER_Y} r={5} fill="#131620" stroke="#ff4257" strokeWidth={2} />
      </Svg>
      <Animated.View pointerEvents="none" style={[styles.pivot, {transform: [{rotate: needle.interpolate({
        inputRange: [0, MAX_SPEED], outputRange: ['-90deg', '90deg'],
      })}]}]}>
        <View style={styles.needle} />
      </Animated.View>
      <Text style={styles.speed}>{kmh} <Text style={styles.units}>km/h</Text></Text>
    </View>
  );
}

const styles = StyleSheet.create({
  dial: {width: WIDTH, alignItems: 'center'},
  pivot: {position: 'absolute', width: 168, height: 168, left: CENTER_X - 84, top: CENTER_Y - 84, alignItems: 'center'},
  needle: {width: 3, height: 82, borderRadius: 2, backgroundColor: '#ff304b'},
  speed: {marginTop: -2, color: '#fff', fontWeight: '900', fontSize: 16, backgroundColor: '#12151ce8', borderRadius: 8, paddingHorizontal: 8},
  units: {fontSize: 10, fontWeight: '700'},
});
