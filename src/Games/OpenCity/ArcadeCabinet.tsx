import React, {useEffect, useRef, useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';

const ROUND_MS = 15_000;
const PADS = ['water-outline', 'flash-outline', 'star-outline', 'planet-outline'];

export default function ArcadeCabinet({best, close, record}: {best: number; close: () => void; record: (score: number) => void}) {
  const [remaining, setRemaining] = useState(15);
  const [score, setScore] = useState(0);
  const [target, setTarget] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const deadline = useRef(0);
  const scoreRef = useRef(0);
  const targetRef = useRef(0);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setRemaining(left);
      if (left > 0) return;
      clearInterval(timer);
      setPlaying(false);
      setFinished(true);
      record(scoreRef.current);
    }, 125);
    return () => clearInterval(timer);
  }, [playing, record]);

  function start() {
    scoreRef.current = 0;
    targetRef.current = Math.floor(Math.random() * PADS.length);
    deadline.current = Date.now() + ROUND_MS;
    setScore(0);
    setRemaining(15);
    setTarget(targetRef.current);
    setFinished(false);
    setPlaying(true);
  }

  function tap(index: number) {
    if (!playing || Date.now() >= deadline.current || index !== targetRef.current) return;
    scoreRef.current += 1;
    setScore(scoreRef.current);
    targetRef.current = (index + 1 + Math.floor(Math.random() * (PADS.length - 1))) % PADS.length;
    setTarget(targetRef.current);
  }

  return (
    <View style={styles.cabinet} accessibilityViewIsModal>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Wave Arcade</Text>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close Wave Arcade" style={styles.close}>
          <Ionicons name="close" color="#e8fff7" size={24} />
        </Pressable>
      </View>
      <Text style={styles.readout}>{finished ? 'Time up' : remaining + 's'}   ·   Score {score}   ·   Best {best}</Text>
      <View style={styles.pads}>
        {PADS.map((icon, index) => (
          <Pressable key={icon} accessibilityRole="button" accessibilityLabel={playing && target === index ? 'Lit pad' : 'Unlit pad'}
            disabled={!playing} onPress={() => tap(index)} style={[styles.pad, playing && target === index && styles.active]}>
            <Ionicons name={icon} size={28} color={playing && target === index ? '#12232a' : '#6e8c9b'} />
          </Pressable>
        ))}
      </View>
      {!playing && <Pressable accessibilityRole="button" onPress={start} style={styles.play}>
        <Text style={styles.playText}>{finished ? 'Play again' : 'Start round'}</Text>
      </Pressable>}
      <Text style={styles.hint}>Tap each lit pad before time runs out.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cabinet: {backgroundColor: '#172b39', borderColor: '#79d9cf', borderWidth: 1, borderRadius: 20,
    padding: 18, width: '100%', maxWidth: 510, gap: 12},
  header: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  title: {color: '#ebfffb', fontSize: 27, fontWeight: '900'},
  close: {minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center'},
  readout: {color: '#8ce9e3', fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums']},
  pads: {flexDirection: 'row', gap: 8},
  pad: {flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
    borderColor: '#426276', backgroundColor: '#213845', borderRadius: 10},
  active: {backgroundColor: '#9cf9d4', borderColor: '#dfffee'},
  play: {alignSelf: 'flex-start', paddingHorizontal: 17, paddingVertical: 11, backgroundColor: '#9cf9d4', borderRadius: 8},
  playText: {fontWeight: '900', color: '#152b2b'},
  hint: {color: '#b5d3d8', fontSize: 13},
});
