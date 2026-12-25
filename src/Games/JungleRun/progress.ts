import {MMKV} from 'react-native-mmkv';
import {create} from 'zustand';
import {dailySeed, dateKey, safeResumeDistance, type Mode, type RunStart} from './runner';

export const AD_COINS = 100;
export const AD_LIMIT = 3;
export const DAILY_GOAL = 80;
export const WALLPAPER_DISTANCE = 350;
export const CONTINUE_PRICES = [75, 150] as const;
export const OUTFITS = [
  {id: 'ranger', name: 'Canopy Ranger', color: '#76a764', price: 0},
  {id: 'amber', name: 'Amber Scout', color: '#e79b4c', price: 250},
  {id: 'river', name: 'River Guide', color: '#50b3ae', price: 500},
  {id: 'orchid', name: 'Orchid Explorer', color: '#c087cc', price: 900},
] as const;
export type OutfitId = typeof OUTFITS[number]['id'];
export type Snapshot = {distance: number; coins: number};
type Active = RunStart & {
  latest: Snapshot; credited: number; status: 'running' | 'result' | 'resume';
};
type Progress = {
  version: 1;
  wallet: number;
  best: number;
  cleanBest: number;
  tutorial: boolean;
  owned: OutfitId[];
  equipped: OutfitId;
  daily: {day: string; coins: number; best: number};
  adReceipts: Record<string, string[]>;
  active: Active | null;
  settings: {reducedMotion: boolean; haptics: boolean; performance: boolean; sound: boolean};
};

const storage = new MMKV({id: 'wallflash.jungle-run'});
const key = 'progress';
const defaults: Progress = {
  version: 1, wallet: 0, best: 0, cleanBest: 0, tutorial: false, owned: ['ranger'], equipped: 'ranger',
  daily: {day: '', coins: 0, best: 0}, adReceipts: {}, active: null,
  settings: {reducedMotion: false, haptics: true, performance: false, sound: true},
};

function load(): Progress {
  try {
    const saved = JSON.parse(storage.getString(key) ?? 'null') as Progress | null;
    return saved?.version === 1 && Number.isSafeInteger(saved.wallet) && saved.wallet >= 0 &&
      Array.isArray(saved.owned) && saved.owned.includes(saved.equipped)
      ? {...defaults, ...saved, settings: {...defaults.settings, ...saved.settings}} : defaults;
  } catch {
    return defaults;
  }
}

export const useJungleProgress = create<Progress>(() => load());

function commit(next: Progress) {
  storage.set(key, JSON.stringify(next));
  useJungleProgress.setState(next, true);
}

function creditRun(progress: Progress, active: Active, completed: boolean): Progress {
  const today = dateKey();
  const earned = Math.max(0, active.latest.coins - active.credited);
  const daily = progress.daily.day === today ? progress.daily : {day: today, coins: 0, best: 0};
  const dailyCoins = active.day === today && active.mode !== 'tutorial' ? daily.coins + earned : daily.coins;
  const distance = Math.floor(active.latest.distance);
  const firstTutorial = active.mode === 'tutorial' && completed && !progress.tutorial;
  const challenge = daily.coins < DAILY_GOAL && dailyCoins >= DAILY_GOAL ? 75 : 0;
  return {...progress,
    wallet: progress.wallet + earned + challenge + (firstTutorial ? 50 : 0),
    best: active.mode === 'endless' ? Math.max(progress.best, distance) : progress.best,
    cleanBest: active.mode === 'endless' && active.continues === 0 ? Math.max(progress.cleanBest, distance) : progress.cleanBest,
    tutorial: progress.tutorial || firstTutorial,
    daily: {day: today, coins: dailyCoins, best: active.mode === 'daily' && active.day === today ? Math.max(daily.best, distance) : daily.best},
    active: {...active, credited: active.latest.coins, status: 'result'},
  };
}

export function recoverRun() {
  const current = useJungleProgress.getState();
  if (current.active?.status === 'running') commit({...creditRun(current, current.active, false), active: null});
  if (current.active?.status === 'resume' && current.active.latest.distance > current.active.distance) {
    const active = current.active;
    const distance = safeResumeDistance(active.latest.distance);
    commit({...current, active: {...active, distance, coins: active.latest.coins, latest: {...active.latest, distance}}});
  }
}

export function startRun(mode: Mode): RunStart {
  const stored = useJungleProgress.getState();
  const progress = stored.active?.status === 'running' ? creditRun(stored, stored.active, false) : stored;
  const stamp = Date.now();
  const day = dateKey(new Date(stamp));
  const random = Math.floor(Math.random() * 0x100000000) >>> 0;
  const run: RunStart = {
    id: `${stamp}-${random}`, mode, day, seed: mode === 'daily' ? dailySeed(day) : random,
    distance: 0, coins: 0, continues: 0,
  };
  commit({...progress, active: {...run, latest: {distance: 0, coins: 0}, credited: 0, status: 'running'}});
  return run;
}

export function saveRun(run: RunStart, result: Snapshot, outcome?: 'failed' | 'completed') {
  const progress = useJungleProgress.getState();
  const active = progress.active;
  if (!active || active.id !== run.id || active.continues !== run.continues || active.status === 'result') return;
  const latest = {distance: Math.max(result.distance, active.latest.distance), coins: Math.max(result.coins, active.latest.coins)};
  if (outcome) {
    commit(creditRun(progress, {...active, latest}, outcome === 'completed'));
  } else if (latest.coins !== active.latest.coins || latest.distance - active.latest.distance >= 12) {
    // Keep a paid checkpoint recoverable until actual progress is saved.
    if (active.status === 'resume' && latest.distance <= active.distance) return;
    commit({...progress, active: {...active, latest}});
  }
}

export function buyContinue(): RunStart | null {
  const progress = useJungleProgress.getState();
  const active = progress.active;
  if (!active || active.mode !== 'endless' || active.status !== 'result') return null;
  const price = CONTINUE_PRICES[active.continues];
  if (price === undefined || progress.wallet < price) return null;
  const distance = safeResumeDistance(active.latest.distance);
  const run = {...active, distance, coins: active.latest.coins, continues: active.continues + 1};
  commit({...progress, wallet: progress.wallet - price, active: {
    ...run, latest: {distance, coins: run.coins}, status: 'resume',
  }});
  return run;
}

export function leaveRun(run?: RunStart, snapshot?: Snapshot) {
  if (run && snapshot) saveRun(run, snapshot, 'failed');
  const progress = useJungleProgress.getState();
  if (progress.active) commit({...progress, active: null});
}

export function buyOrEquip(id: OutfitId) {
  const progress = useJungleProgress.getState();
  const outfit = OUTFITS.find(item => item.id === id);
  if (!outfit) return;
  const owned = progress.owned.includes(id);
  if (owned) commit({...progress, equipped: id});
  else if (progress.wallet >= outfit.price) {
    commit({...progress, wallet: progress.wallet - outfit.price, owned: [...progress.owned, id], equipped: id});
  }
}

export function grantAdCoins(shownAt: Date, attempt: string) {
  const progress = useJungleProgress.getState();
  const day = dateKey(shownAt);
  const ledger = progress.adReceipts[day] ?? [];
  if (ledger.includes(attempt) || ledger.length >= AD_LIMIT) return;
  const recent = Object.fromEntries(Object.entries({...progress.adReceipts, [day]: [...ledger, attempt]})
    .sort(([first], [second]) => second.localeCompare(first)).slice(0, 8));
  commit({...progress, wallet: progress.wallet + AD_COINS, adReceipts: recent});
}

export function toggleSetting(setting: keyof Progress['settings']) {
  const progress = useJungleProgress.getState();
  commit({...progress, settings: {...progress.settings, [setting]: !progress.settings[setting]}});
}
