import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {MMKV} from 'react-native-mmkv';
import {useStore} from 'zustand';
import {useShallow} from 'zustand/react/shallow';
import {initialProgress, readProgress, saveProgress} from '../../src/Games/OpenCity/progress';
import {createProgressStore, selectDisplayedProgress} from '../../src/Games/OpenCity/progressStore';

let mockWriteFailure = false;
jest.mock('react-native-mmkv', () => ({
  MMKV: jest.fn(() => {
    const values = new Map();
    const listeners = new Set();
    return {
      getString: jest.fn(key => values.get(key)),
      set: (key, value) => {
        if (mockWriteFailure) throw new Error('Disk write failed');
        values.set(key, value);
        listeners.forEach(listener => listener(key));
      },
      addOnValueChangedListener: listener => {
        listeners.add(listener);
        return {remove: () => listeners.delete(listener)};
      },
    };
  }),
}));

test('checkpoint and pickup saves update storage without rerendering the progress display', () => {
  const activeJob = {id: 'checkpoint', attempt: 1, checkpoint: 0, remaining: 60};
  const store = createProgressStore({...initialProgress, activeJob});
  const subscription = store.watch();
  const {getString} = MMKV.mock.results.at(-1).value;
  getString.mockClear();
  const renderDisplay = jest.fn();
  const onChange = jest.fn();
  const unsubscribe = store.subscribe(onChange);
  function Display() {
    renderDisplay(useStore(store, useShallow(selectDisplayedProgress)));
    return null;
  }

  let tree;
  try {
    act(() => { tree = renderer.create(<Display />); });
    const pickup = {vehicle: 'ferrari', x: -24, z: 57.8, yaw: 0};
    act(() => store.save({...store.getState(), activeJob: {...activeJob, checkpoint: 1}, pickup}));

    expect(renderDisplay).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(getString).not.toHaveBeenCalled();
    expect(readProgress()).toMatchObject({activeJob: {checkpoint: 1}, pickup});

    act(() => store.save({...store.getState(), cash: 100, activeJob: null}));
    expect(renderDisplay).toHaveBeenCalledTimes(2);
    expect(renderDisplay).toHaveBeenLastCalledWith(expect.objectContaining({cash: 100, hasActiveJob: false}));
  } finally {
    if (tree) act(() => { tree.unmount(); });
    unsubscribe();
    subscription.remove();
  }
});

test('a failed save keeps the current progress, and external saves still reach a watching session', () => {
  const store = createProgressStore(initialProgress);
  const subscription = store.watch();
  try {
    mockWriteFailure = true;
    expect(() => store.save({...initialProgress, cash: 300})).toThrow('Disk write failed');
    expect(store.getState()).toBe(initialProgress);

    mockWriteFailure = false;
    saveProgress({...initialProgress, cash: 200});
    expect(store.getState().cash).toBe(200);
  } finally {
    mockWriteFailure = false;
    subscription.remove();
  }
});
