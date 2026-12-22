import {createStore} from 'zustand/vanilla';
import {saveProgress, watchProgress, type Progress} from './progress';

export function createProgressStore(initial: Progress) {
  const store = createStore<Progress>(() => initial);
  let writing = false;

  function save(next: Progress) {
    writing = true;
    try {
      saveProgress(next);
    } finally {
      writing = false;
    }
    store.setState(next, true);
  }

  function watch() {
    // MMKV notifies listeners during our own write. Save publishes the new snapshot after the write succeeds.
    return watchProgress(next => store.setState(next, true), initial.graphics, () => !writing);
  }

  return {...store, save, watch};
}

export function selectDisplayedProgress(progress: Progress) {
  return {
    cash: progress.cash,
    arcadeBest: progress.arcadeBest,
    engineLevel: progress.engineLevel,
    muted: progress.muted,
    graphics: progress.graphics,
    completed: progress.completed,
    records: progress.records,
    medals: progress.medals,
    owned: progress.owned,
    ownedOutfits: progress.ownedOutfits,
    equippedOutfit: progress.equippedOutfit,
    history: progress.history,
    adDay: progress.adDay,
    adCount: progress.adCount,
    hasActiveJob: progress.activeJob !== null,
  };
}
