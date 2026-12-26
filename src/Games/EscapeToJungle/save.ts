import {MMKV} from 'react-native-mmkv';
import {create} from 'zustand';
import {LEVEL, freshCheckpoint, type Checkpoint, type Puzzle} from './level';

const SAVE_KEY = 'escape-to-jungle-v2';
const LEGACY_KEY = 'progress';
export const AD_REWARD = 30;
export const AD_CAP = 3;
export const HINT_PRICE = {clue: 5, action: 10} as const;
const FIRST_CLEAR = 25;
const OUTFITS = ['ranger', 'amber', 'river', 'orchid'] as const;

export type Outfit = typeof OUTFITS[number];
export type Hint = keyof typeof HINT_PRICE;
type HintLedger = Partial<Record<Puzzle, Hint>>;
type Settings = {reducedMotion: boolean; haptics: boolean; performance: boolean; sound: boolean};
export type EscapeProgress = {
  version: 2;
  wallet: number;
  claimedCoins: Record<string, string[]>;
  cleared: string[];
  hints: Record<string, HintLedger>;
  receipts: Record<string, string[]>;
  active: (Checkpoint & {attempt: string; earned: number}) | null;
  owned: Outfit[];
  equipped: Outfit;
  wallpaper: boolean;
  settings: Settings;
};

const storage = new MMKV({id: 'wallflash.jungle-run'});
export const useEscapeProgress = create<{progress: EscapeProgress | null}>(() => ({progress: null}));
const settings: Settings = {reducedMotion: false, haptics: true, performance: false, sound: true};

export function utcDay(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function isOutfit(value: unknown): value is Outfit {
  return OUTFITS.some(outfit => outfit === value);
}

function amount(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function settingValues(value?: Partial<Settings>): Settings {
  return {
    reducedMotion: typeof value?.reducedMotion === 'boolean' ? value.reducedMotion : settings.reducedMotion,
    haptics: typeof value?.haptics === 'boolean' ? value.haptics : settings.haptics,
    performance: typeof value?.performance === 'boolean' ? value.performance : settings.performance,
    sound: typeof value?.sound === 'boolean' ? value.sound : settings.sound,
  };
}

function recentReceipts(value: Record<string, unknown> | undefined): Record<string, string[]> {
  return Object.fromEntries(Object.entries(value ?? {})
    .filter(([day, ids]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && Array.isArray(ids))
    .sort(([a], [b]) => b.localeCompare(a)).slice(0, 8)
    .map(([day, ids]) => [day, [...new Set((ids as unknown[]).filter((id): id is string => typeof id === 'string'))]]));
}

export function migrateLegacy(raw: string | undefined): EscapeProgress {
  const progress: EscapeProgress = {
    version: 2, wallet: raw === undefined ? 15 : 0, claimedCoins: {}, cleared: [], hints: {}, receipts: {},
    active: null, owned: ['ranger'], equipped: 'ranger', wallpaper: false, settings: {...settings},
  };
  if (raw === undefined) return progress;
  try {
    const legacy = JSON.parse(raw);
    if (legacy?.version !== 1) return progress;
    const active = legacy.active;
    const pending = active && ['running', 'result', 'resume'].includes(active.status)
      ? Math.max(0, amount(active.latest?.coins) - amount(active.credited)) : 0;
    progress.wallet = Math.min(Number.MAX_SAFE_INTEGER, amount(legacy.wallet) + pending);
    progress.owned = ['ranger', ...new Set<Outfit>((Array.isArray(legacy.owned) ? legacy.owned : [])
      .filter((item: unknown) => isOutfit(item) && item !== 'ranger'))];
    if (isOutfit(legacy.equipped) && progress.owned.includes(legacy.equipped)) progress.equipped = legacy.equipped;
    progress.wallpaper = Math.max(amount(legacy.best), active?.mode === 'endless' ? amount(active.latest?.distance) : 0) >= 350;
    progress.settings = settingValues(legacy.settings);
    progress.receipts = recentReceipts(legacy.adReceipts);
  } catch {
    // Leave the original record intact even when its contents are unreadable.
  }
  return progress;
}

function current(): EscapeProgress {
  const progress = useEscapeProgress.getState().progress;
  if (!progress) throw new Error('Escape to Jungle save is unavailable.');
  return progress;
}

function commit(progress: EscapeProgress) {
  storage.set(SAVE_KEY, JSON.stringify(progress));
  useEscapeProgress.setState({progress});
}

export function loadEscape() {
  const loaded = useEscapeProgress.getState().progress;
  if (loaded) return loaded;
  const raw = storage.getString(SAVE_KEY);
  if (raw === undefined) {
    const progress = migrateLegacy(storage.getString(LEGACY_KEY));
    commit(progress);
    return progress;
  }
  let saved: EscapeProgress | null = null;
  try {
    saved = JSON.parse(raw) as EscapeProgress | null;
  } catch {
    saved = null;
  }
  if (saved?.version !== 2 || amount(saved.wallet) !== saved.wallet || !Array.isArray(saved.cleared) ||
    !Array.isArray(saved.owned) || !saved.owned.includes(saved.equipped) || !isOutfit(saved.equipped) ||
    !saved.claimedCoins || !saved.hints || !saved.receipts) {
    const progress = migrateLegacy(storage.getString(LEGACY_KEY));
    commit(progress);
    return progress;
  }
  const activeValid = !saved.active || (saved.active.levelId === LEVEL.id && saved.active.contentVersion === LEVEL.contentVersion &&
    Number.isInteger(saved.active.checkpoint) && saved.active.checkpoint >= 0 &&
    saved.active.checkpoint < LEVEL.checkpoints.length && Array.isArray(saved.active.coins) &&
    [0, 1, 2].includes(saved.active.detent) && typeof saved.active.attempt === 'string');
  const progress = {...saved, active: activeValid ? saved.active : null, settings: settingValues(saved.settings)};
  if (!activeValid) commit(progress);
  else useEscapeProgress.setState({progress});
  return progress;
}

let serial = 0;

export function beginLevel(resume: boolean) {
  const progress = current();
  if (resume && progress.active && !progress.active.complete) return progress.active;
  const active = {...freshCheckpoint(), coins: [...(progress.claimedCoins[LEVEL.id] ?? [])], earned: 0, attempt: `${Date.now()}-${++serial}`};
  commit({...progress, active});
  return active;
}

export function saveCheckpoint(attempt: string, state: Checkpoint) {
  const progress = current();
  if (!progress.active || attempt !== progress.active.attempt || progress.active.complete) return 0;
  if (state.levelId !== progress.active.levelId || state.contentVersion !== progress.active.contentVersion) return 0;
  const oldClaims = progress.claimedCoins[state.levelId] ?? [];
  const claimed = [...new Set([...oldClaims, ...state.coins.filter(id => LEVEL.coins.some(coin => coin.id === id))])];
  const gate = progress.active.gate || state.gate;
  const bridge = gate && (progress.active.bridge || state.bridge);
  const complete = gate && bridge && state.complete;
  const first = complete && !progress.cleared.includes(state.levelId);
  const reward = (claimed.length - oldClaims.length) * 3 + (first ? FIRST_CLEAR : 0);
  const active = {...state, gate, bridge, complete, detent: bridge ? 2 : state.detent, coins: claimed,
    checkpoint: Math.max(progress.active.checkpoint, Math.min(state.checkpoint, bridge ? 2 : gate ? 1 : 0)),
    attempt, earned: amount(progress.active.earned) + reward};
  commit({...progress, active, wallet: Math.min(Number.MAX_SAFE_INTEGER, progress.wallet + reward),
    claimedCoins: {...progress.claimedCoins, [state.levelId]: claimed},
    cleared: first ? [...progress.cleared, state.levelId] : progress.cleared});
  return reward;
}

export function buyHint(puzzle: Puzzle, hint: Hint) {
  const progress = current();
  const active = progress.active;
  if (!active || (puzzle === 'yard' ? active.gate : active.bridge)) return false;
  const ledger = progress.hints[active.levelId] ?? {};
  const previous = ledger[puzzle];
  if (previous === hint || previous === 'action' || (hint === 'action' && previous !== 'clue') ||
    progress.wallet < HINT_PRICE[hint]) return false;
  commit({...progress, wallet: progress.wallet - HINT_PRICE[hint],
    hints: {...progress.hints, [active.levelId]: {...ledger, [puzzle]: hint}}});
  return true;
}

export function grantAdReward(shownAt: Date, id: string) {
  const progress = current();
  const day = utcDay(shownAt);
  const receipts = progress.receipts[day] ?? [];
  if (receipts.length >= AD_CAP || Object.values(progress.receipts).some(dayIds => dayIds.includes(id))) return false;
  commit({...progress, wallet: Math.min(Number.MAX_SAFE_INTEGER, progress.wallet + AD_REWARD),
    receipts: recentReceipts({...progress.receipts, [day]: [...receipts, id]})});
  return true;
}

export function toggleEscapeSetting(key: keyof Settings) {
  const progress = current();
  commit({...progress, settings: {...progress.settings, [key]: !progress.settings[key]}});
}

export function equipEscapeOutfit(outfit: Outfit) {
  const progress = current();
  if (progress.owned.includes(outfit)) commit({...progress, equipped: outfit});
}
