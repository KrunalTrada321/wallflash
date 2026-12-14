import {MMKV} from 'react-native-mmkv';
import {DELIVERY_REWARD, DELIVERY_SECONDS, MAX_ENGINE_LEVEL} from './simulation';

export type Progress = {
  version: 1;
  cash: number;
  deliveries: number;
  engineLevel: number;
  bestSeconds: number | null;
  lastSuccessfulAttempt: number;
  muted: boolean;
};

export const initialProgress: Progress = {
  version: 1,
  cash: 0,
  deliveries: 0,
  engineLevel: 0,
  bestSeconds: null,
  lastSuccessfulAttempt: 0,
  muted: false,
};

const PROGRESS_KEY = 'progress';
let storage: MMKV | undefined;

function getStorage() {
  storage ??= new MMKV({id: 'wallflash.open-city'});
  return storage;
}

function unsignedInteger(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function decodeProgress(raw: string | undefined): Progress {
  if (!raw) {
    return initialProgress;
  }
  try {
    const saved = JSON.parse(raw) as Partial<Progress> | null;
    if (!saved || (saved.version !== undefined && saved.version !== 1)) {
      return initialProgress;
    }
    const best = saved.bestSeconds;
    return {
      version: 1,
      cash: unsignedInteger(saved.cash),
      deliveries: unsignedInteger(saved.deliveries),
      engineLevel: Math.min(MAX_ENGINE_LEVEL, unsignedInteger(saved.engineLevel)),
      bestSeconds: typeof best === 'number' && best > 0 && best <= DELIVERY_SECONDS ? best : null,
      lastSuccessfulAttempt: unsignedInteger(saved.lastSuccessfulAttempt),
      muted: saved.muted === true,
    };
  } catch {
    return initialProgress;
  }
}

export function readProgress(): Progress {
  return decodeProgress(getStorage().getString(PROGRESS_KEY));
}

export function saveProgress(progress: Progress) {
  getStorage().set(PROGRESS_KEY, JSON.stringify(progress));
}

export function recordDelivery(progress: Progress, attempt: number, seconds: number): Progress {
  if (attempt <= progress.lastSuccessfulAttempt) {
    return progress;
  }
  return {
    ...progress,
    cash: progress.cash + DELIVERY_REWARD,
    deliveries: progress.deliveries + 1,
    lastSuccessfulAttempt: attempt,
    bestSeconds: Math.min(progress.bestSeconds ?? seconds, seconds),
  };
}

export function enginePrice(level: number) {
  return DELIVERY_REWARD + level * 60;
}

export function buyEngineUpgrade(progress: Progress): Progress {
  const price = enginePrice(progress.engineLevel);
  if (progress.engineLevel >= MAX_ENGINE_LEVEL || progress.cash < price) {
    return progress;
  }
  return {...progress, cash: progress.cash - price, engineLevel: progress.engineLevel + 1};
}
