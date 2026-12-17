import React, {useEffect, useRef} from 'react';
import {Animated, StyleSheet, Text, View} from 'react-native';
import {BIKES, bikeTelemetry, type BikeId} from './bikes';

export function BikeHud({id, speed, steering, charge}: {id: BikeId; speed: number; steering: number; charge: number}) {
  const needle = useRef(new Animated.Value(0)).current;
  const telemetry = bikeTelemetry(id, speed, steering);
  useEffect(() => {
    const motion = Animated.timing(needle, {toValue: Math.min(1, Math.abs(speed) / BIKES[id].speed), duration: 180, useNativeDriver: true});
    motion.start();
    return () => motion.stop();
  }, [id, speed, needle]);
  return <View style={[styles.panel, {borderColor: BIKES[id].color}]} accessibilityLabel="Bike instruments">
    <View style={styles.row}><Text style={styles.title}>{BIKES[id].name}</Text><Text style={styles.gear}>{telemetry.gear}</Text></View>
    <View style={styles.row}>
      <View style={styles.dial}><Animated.View style={[styles.needle, {transform: [{rotate: needle.interpolate({inputRange: [0, 1], outputRange: ['-75deg', '75deg']})}]}]} /></View>
      <Text style={styles.speed}>{Math.round(Math.abs(speed) * 3.6)}<Text style={styles.label}> km/h</Text></Text>
    </View>
    <Text style={styles.label}>RPM</Text><View style={styles.track}><View style={[styles.fill, {width: `${telemetry.rpm * 100}%`, backgroundColor: BIKES[id].color}]} /></View>
    <Text style={styles.label}>Assist charge {Math.round(charge * 100)}% · Lean {Math.round(telemetry.lean * 180 / Math.PI)}°</Text>
    <View style={styles.track}><View style={[styles.fill, {width: `${charge * 100}%`}]} /></View>
    <Text style={styles.hint}>Primitive placeholder · Recharge while stopped</Text>
  </View>;
}

const styles = StyleSheet.create({
  panel: {minWidth: 180, maxWidth: 300, backgroundColor: '#0b1826ed', borderWidth: 1, borderRadius: 14, padding: 10, gap: 5},
  row: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8},
  title: {color: '#ebfaff', fontSize: 12, fontWeight: '900'},
  gear: {color: '#69f7dc', fontSize: 24, fontWeight: '900'},
  speed: {color: '#ffffff', fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums']},
  label: {color: '#bdd9e7', fontSize: 10}, hint: {color: '#9badbf', fontSize: 9},
  dial: {width: 40, height: 30, borderTopWidth: 2, borderColor: '#5cf1da', borderRadius: 20, alignItems: 'center', justifyContent: 'center'},
  needle: {height: 22, width: 2, backgroundColor: '#ffb46c'},
  track: {height: 4, backgroundColor: '#324355', overflow: 'hidden', borderRadius: 2},
  fill: {height: '100%', backgroundColor: '#66e9cd'},
});
