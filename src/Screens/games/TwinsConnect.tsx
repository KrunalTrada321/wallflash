import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import LinearGradient from 'react-native-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import GameSound from '../../Utils/GameSoundEffects';
import { useGameInterstitialAd } from '../../Components/Useinterstitialad';
import { AppOpenAdManager } from '../../Components/AppOpenAdManager';
import {
  CURRENT_LEVEL_KEY, LEVEL_PROGRESS_KEY, TOTAL_LEVELS, extendStroke, getBoardProgress,
  getLevelIcon, getLevelSize, makePuzzle, readLevel, startStroke, type Cell, type Paths,
} from '../../Games/TwinsConnect/puzzle';

const ACCENT = '#82ECCF';
const TEXT = '#FFF5FB';
const MUTED = '#C6B5CE';
const BORDER = '#513E5B';
const MAX_UNDOS = 40;

type Stroke = {
  origin: Cell;
  pair: NonNullable<ReturnType<typeof startStroke>>['pair'];
  before: Paths;
};

function GameButton({ icon, label, onPress, disabled = false, compact = false }: {
  icon: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.control, compact && styles.iconControl, disabled && styles.disabled, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={20} color={compact ? TEXT : ACCENT} />
      {!compact && <Text style={styles.controlText}>{label}</Text>}
    </Pressable>
  );
}

export default function TwinsConnect() {
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const [boardAreaHeight, setBoardAreaHeight] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [level, setLevel] = useState(0);
  const [completed, setCompleted] = useState(0);
  const [paths, setPaths] = useState<Paths>({});
  const [history, setHistory] = useState<Paths[]>([]);
  const [drawing, setDrawing] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'levels' | 'win' | null>(null);
  const [muted, setMuted] = useState(GameSound.isMuted());
  const [advancing, setAdvancing] = useState(false);
  const completedRef = useRef(0);
  const pathsRef = useRef<Paths>({});
  const strokeRef = useRef<Stroke | null>(null);

  const puzzle = useMemo(() => makePuzzle(level), [level]);
  const maxBoardSize = Math.min(500, width - 54);
  const cellSize = Math.max(1, Math.floor(Math.min(maxBoardSize, boardAreaHeight - 16) / puzzle.size));
  const boardSize = puzzle.size * cellSize;
  const { connected, filled } = getBoardProgress(puzzle, paths);
  const totalCells = puzzle.size * puzzle.size;
  const percent = Math.round(filled / totalCells * 100);
  const { showNaturalAd } = useGameInterstitialAd({ transitionInterval: 4, cooldownSeconds: 90 });
  useEffect(() => {
    if (dialog !== 'win' || !advancing) {
      return;
    }
    const timer = setTimeout(() => showNaturalAd(() => setAdvancing(false)), 500);
    return () => clearTimeout(timer);
  }, [dialog, advancing, showNaturalAd]);

  useFocusEffect(React.useCallback(() => {
    AppOpenAdManager.setGameActive(true);
    return () => {
      AppOpenAdManager.setGameActive(false);
      GameSound.stopAll();
    };
  }, []));

  useEffect(() => GameSound.subscribe(setMuted), []);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.multiGet([LEVEL_PROGRESS_KEY, CURRENT_LEVEL_KEY])
      .then(([[, savedCompleted], [, savedLevel]]) => {
        if (!mounted) return;
        const count = readLevel(savedCompleted, TOTAL_LEVELS);
        const lastUnlocked = Math.min(count, TOTAL_LEVELS - 1);
        completedRef.current = count;
        setCompleted(count);
        setLevel(savedLevel === null ? lastUnlocked : readLevel(savedLevel, lastUnlocked));
      })
      .catch(error => console.warn('Could not load Twins Connect progress', error))
      .finally(() => { if (mounted) setLoaded(true); });
    return () => { mounted = false; };
  }, []);

  const updatePaths = React.useCallback((next: Paths) => {
    pathsRef.current = next;
    setPaths(next);
  }, []);

  const clearBoard = () => {
    strokeRef.current = null;
    setDrawing(null);
    setHistory([]);
    updatePaths({});
  };

  const goToLevel = (index: number) => {
    clearBoard();
    setLevel(index);
    setDialog(null);
    void AsyncStorage.setItem(CURRENT_LEVEL_KEY, String(index))
      .catch(error => console.warn('Could not save Twins Connect level', error));
  };

  const nextLevel = () => {
    if (level === TOTAL_LEVELS - 1) {
      setDialog('levels');
      return;
    }
    goToLevel(level + 1);
  };

  const reset = () => {
    GameSound.playReset();
    clearBoard();
    setDialog(null);
  };

  const undo = () => {
    const previous = history[history.length - 1];
    if (!previous) return;
    GameSound.playReset();
    updatePaths(previous);
    setHistory(history.slice(0, -1));
  };

  const finishStroke = React.useCallback((canceled: boolean) => {
    const stroke = strokeRef.current;
    strokeRef.current = null;
    setDrawing(null);
    if (!stroke || stroke.before === pathsRef.current) return;
    if (canceled) {
      updatePaths(stroke.before);
      return;
    }
    setHistory(previous => [...previous.slice(1 - MAX_UNDOS), stroke.before]);
    const progress = getBoardProgress(puzzle, pathsRef.current);
    if (progress.connected.size !== puzzle.pairs.length) return;
    if (progress.filled !== totalCells) {
      GameSound.playIncomplete();
      return;
    }

    GameSound.playWin();
    setAdvancing(level + 1 > completedRef.current && level + 1 < TOTAL_LEVELS);
    setDialog('win');
    const nextCompleted = Math.max(completedRef.current, level + 1);
    completedRef.current = nextCompleted;
    setCompleted(nextCompleted);
    void AsyncStorage.multiSet([
      [LEVEL_PROGRESS_KEY, String(nextCompleted)],
      [CURRENT_LEVEL_KEY, String(Math.min(level + 1, TOTAL_LEVELS - 1))],
    ]).catch(error => console.warn('Could not save Twins Connect progress', error));
  }, [level, puzzle, totalCells, updatePaths]);

  const pan = useMemo(() => {
    const toCell = ({ x, y }: Cell) => ({
      x: Math.max(0, Math.min(puzzle.size - 1, Math.floor(x / cellSize))),
      y: Math.max(0, Math.min(puzzle.size - 1, Math.floor(y / cellSize))),
    });
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: event => {
        const origin = { x: event.nativeEvent.locationX, y: event.nativeEvent.locationY };
        const before = pathsRef.current;
        const stroke = startStroke(puzzle, before, toCell(origin));
        if (!stroke) return;
        strokeRef.current = { origin, pair: stroke.pair, before };
        setDrawing(stroke.pair.id);
        GameSound.playTap();
        updatePaths(stroke.paths);
      },
      onPanResponderMove: (_, gesture) => {
        const stroke = strokeRef.current;
        if (!stroke) return;
        const target = toCell({ x: stroke.origin.x + gesture.dx, y: stroke.origin.y + gesture.dy });
        const result = extendStroke(puzzle, pathsRef.current, stroke.pair, target);
        if (!result) return;
        updatePaths(result.paths);
        if (result.connected) GameSound.playConnect();
        else if (result.cut) GameSound.playCut();
        else GameSound.playStep(result.length);
      },
      onPanResponderRelease: () => finishStroke(false),
      onPanResponderTerminate: () => finishStroke(true),
    });
  }, [cellSize, finishStroke, puzzle, updatePaths]);

  const status = connected.size === puzzle.pairs.length && filled < totalCells
    ? 'Fill the remaining tiles to finish.'
    : 'Drag between matching tiles and fill the board.';

  return (
    <LinearGradient colors={['#2A1833', '#160F21', '#120C1B']} style={styles.screen}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <GameButton compact icon="arrow-back" label="Back to games" onPress={() => navigation.goBack()} />
          <Text style={styles.title}>Twins Connect</Text>
          <GameButton
            compact
            icon={muted ? 'volume-mute-outline' : 'volume-high-outline'}
            label={muted ? 'Turn sound on' : 'Mute sound'}
            onPress={() => { void GameSound.toggleMute(); }}
          />
        </View>

        {loaded ? (
          <>
            <View style={styles.stats}>
              <View style={styles.statsRow}>
                <Text style={styles.level}>Level {level + 1}</Text>
                <Text style={styles.pairs}>{connected.size}/{puzzle.pairs.length} linked</Text>
              </View>
              <View style={styles.statsRow}>
                <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <View style={[styles.progress, { width: `${percent}%` }]} />
                </View>
                <Text style={styles.percent}>{percent}% filled</Text>
              </View>
            </View>

            <View style={styles.boardArea} onLayout={event => setBoardAreaHeight(event.nativeEvent.layout.height)}>
              {boardAreaHeight > 0 && (
                <View style={styles.boardFrame}>
                  <View style={[styles.board, { width: boardSize, height: boardSize }]} {...pan.panHandlers}>
                    <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
                      {Array.from({ length: totalCells }, (_, index) => (
                        <View
                          key={index}
                          style={[styles.cell, {
                            width: cellSize - 2, height: cellSize - 2,
                            left: index % puzzle.size * cellSize + 1,
                            top: Math.floor(index / puzzle.size) * cellSize + 1,
                          }]}
                        />
                      ))}
                      <Svg width={boardSize} height={boardSize} style={StyleSheet.absoluteFillObject}>
                        {puzzle.pairs.map(pair => {
                          const path = paths[pair.id];
                          if (!path || path.length < 2) return null;
                          const points = path.map((cell, index) =>
                            `${index === 0 ? 'M' : 'L'} ${(cell.x + 0.5) * cellSize} ${(cell.y + 0.5) * cellSize}`,
                          ).join(' ');
                          return (
                            <React.Fragment key={pair.id}>
                              <Path d={points} stroke={pair.color} strokeOpacity={0.24} strokeWidth={cellSize * 0.45} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                              <Path d={points} stroke={pair.color} strokeWidth={cellSize * (drawing === pair.id ? 0.26 : 0.21)} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                            </React.Fragment>
                          );
                        })}
                      </Svg>
                      {puzzle.pairs.flatMap(pair => [pair.start, pair.end].map((cell, index) => (
                        <View
                          key={`${pair.id}-${index}`}
                          style={[styles.tile, {
                            left: (cell.x + 0.1) * cellSize, top: (cell.y + 0.1) * cellSize,
                            width: cellSize * 0.8, height: cellSize * 0.8,
                            borderRadius: cellSize * 0.24, borderColor: pair.color,
                            backgroundColor: pair.color + (connected.has(pair.id) ? '60' : '30'),
                            borderWidth: drawing === pair.id ? 2 : 1,
                          }]}
                        >
                          <Text allowFontScaling={false} style={[styles.tileIcon, { fontSize: cellSize * 0.47 }]}>
                            {pair.icon}
                          </Text>
                        </View>
                      )))}
                    </View>
                  </View>
                </View>
              )}
            </View>

            <Text style={styles.status}>{status}</Text>
            <View style={styles.toolbar}>
              <GameButton icon="arrow-undo-outline" label="Undo" onPress={undo} disabled={history.length === 0 || drawing !== null} />
              <GameButton icon="refresh" label="Reset" onPress={reset} disabled={filled === 0 || drawing !== null} />
              <GameButton icon="grid-outline" label="Levels" onPress={() => setDialog('levels')} disabled={drawing !== null} />
            </View>
          </>
        ) : (
          <View style={styles.loading}><ActivityIndicator color={ACCENT} size="large" /></View>
        )}
      </SafeAreaView>

      <Modal
        transparent animationType="fade" visible={dialog === 'win'}
        onRequestClose={() => { if (!advancing) setDialog(null); }}
      >
        <View style={styles.scrim}>
          <View style={styles.dialog} accessibilityViewIsModal>
            <View style={styles.winIcon}><Ionicons name="checkmark" size={32} color={ACCENT} /></View>
            <Text accessibilityRole="header" style={styles.dialogTitle}>Level {level + 1} complete</Text>
            <Text style={styles.dialogText}>{puzzle.pairs.length} pairs linked · Every tile filled</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: advancing, busy: advancing }}
              disabled={advancing}
              onPress={nextLevel}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              {advancing ? <ActivityIndicator color="#123429" /> : (
                <>
                  <Text style={styles.primaryLabel}>{level < TOTAL_LEVELS - 1 ? 'Next level' : 'View levels'}</Text>
                  <Ionicons name="arrow-forward" size={20} color="#123429" />
                </>
              )}
            </Pressable>
            <Pressable accessibilityRole="button" onPress={reset} disabled={advancing} style={styles.textButton}>
              <Text style={styles.controlText}>Replay level</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal transparent animationType="fade" visible={dialog === 'levels'} onRequestClose={() => setDialog(null)}>
        <View style={styles.scrim}>
          <View style={[styles.dialog, styles.levelDialog]} accessibilityViewIsModal>
            <View style={styles.statsRow}>
              <View>
                <Text accessibilityRole="header" style={styles.dialogTitle}>Choose a level</Text>
                <Text style={styles.dialogText}>{completed} of {TOTAL_LEVELS} completed</Text>
              </View>
              <GameButton compact icon="close" label="Close levels" onPress={() => setDialog(null)} />
            </View>
            <ScrollView style={styles.levelScroll} contentContainerStyle={styles.levelGrid} showsVerticalScrollIndicator={false}>
              {Array.from({ length: TOTAL_LEVELS }, (_, index) => {
                const locked = index > completed;
                const current = index === level;
                return (
                  <Pressable
                    key={index}
                    accessibilityRole="button"
                    accessibilityLabel={`Level ${index + 1}${locked ? ', locked' : index < completed ? ', completed' : ''}`}
                    accessibilityState={{ disabled: locked, selected: current }}
                    disabled={locked}
                    onPress={() => {
                      GameSound.playTap();
                      if (current) setDialog(null);
                      else goToLevel(index);
                    }}
                    style={({ pressed }) => [styles.levelTile, locked && styles.disabled, current && styles.levelCurrent, pressed && styles.pressed]}
                  >
                    {locked ? <Ionicons name="lock-closed-outline" size={19} color={MUTED} /> : (
                      <Text style={styles.levelIcon}>{getLevelIcon(index)}</Text>
                    )}
                    <Text style={styles.controlText}>{index + 1}</Text>
                    {index < completed && <Ionicons name="checkmark-circle" size={13} color={ACCENT} style={styles.levelCheck} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 10, gap: 12 },
  title: { flexShrink: 1, color: TEXT, fontSize: 23, fontWeight: '800', letterSpacing: -0.6 },
  iconControl: { flex: 0, width: 44, height: 44 },
  stats: { marginHorizontal: 18, paddingHorizontal: 14, paddingVertical: 12, gap: 8, borderRadius: 18, borderWidth: 1, borderColor: BORDER, backgroundColor: '#2B2035' },
  statsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  level: { color: TEXT, fontSize: 18, fontWeight: '800' },
  pairs: { color: ACCENT, fontSize: 13, fontWeight: '700' },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: '#46354F' },
  progress: { height: '100%', backgroundColor: ACCENT, borderRadius: 3 },
  percent: { color: MUTED, fontSize: 12, fontWeight: '600', minWidth: 63, textAlign: 'right' },
  boardArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  boardFrame: { padding: 7, backgroundColor: '#24182D', borderRadius: 20, borderWidth: 1, borderColor: BORDER },
  board: { backgroundColor: '#160E21', borderRadius: 13, overflow: 'hidden' },
  cell: { position: 'absolute', backgroundColor: '#372841', borderRadius: 4 },
  tile: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  tileIcon: { includeFontPadding: false },
  status: { color: MUTED, fontSize: 13, textAlign: 'center', paddingHorizontal: 18, marginBottom: 14 },
  toolbar: { width: '100%', maxWidth: 540, alignSelf: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 18, paddingBottom: 12 },
  control: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, backgroundColor: '#302238', borderRadius: 13, borderColor: BORDER, borderWidth: 1 },
  controlText: { color: TEXT, fontWeight: '700', fontSize: 13 },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.72 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrim: { flex: 1, backgroundColor: 'rgba(12,7,17,0.82)', alignItems: 'center', justifyContent: 'center', padding: 18 },
  dialog: { width: '100%', maxWidth: 430, alignItems: 'center', gap: 10, padding: 20, borderRadius: 24, borderWidth: 1, borderColor: BORDER, backgroundColor: '#2A2034' },
  dialogTitle: { color: TEXT, fontSize: 23, fontWeight: '800', letterSpacing: -0.5 },
  dialogText: { color: MUTED, fontSize: 13, marginTop: 4 },
  winIcon: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center', backgroundColor: '#29423E', borderRadius: 23 },
  primaryButton: { width: '100%', minHeight: 48, marginTop: 10, borderRadius: 15, backgroundColor: ACCENT, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primaryLabel: { color: '#123429', fontSize: 15, fontWeight: '800' },
  textButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center' },
  levelDialog: { maxHeight: '85%', alignItems: 'stretch' },
  levelScroll: { flexGrow: 0, marginTop: 6 },
  levelGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  levelTile: { width: '23%', minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 12, borderWidth: 1, borderColor: BORDER, backgroundColor: '#3A2A44' },
  levelCurrent: { borderColor: ACCENT, backgroundColor: '#27413E' },
  levelIcon: { fontSize: 20 },
  levelCheck: { position: 'absolute', top: 4, right: 5 },
});
