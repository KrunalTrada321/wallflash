import {useEffect, useRef} from 'react';
import {AudioContext, decodeAudioData, type AudioBuffer, type AudioBufferSourceNode, type GainNode} from 'react-native-audio-api';
import Base64 from 'crypto-js/enc-base64';
import {readFileAssets} from 'react-native-fs';
import type {VehicleMode} from './campaign';

const assets = {
  engine: 'engine_loop.wav',
  rotor: 'rotor_loop.wav',
  nitro: 'nitro_rush.wav',
  checkpoint: 'checkpoint_tone.wav',
  latch: 'door_latch.wav',
  step1: 'footstep_1.wav',
  step2: 'footstep_2.wav',
  step3: 'footstep_3.wav',
  step4: 'footstep_4.wav',
  tile1: 'tile_step_1.wav',
  tile2: 'tile_step_2.wav',
  horn: 'horn.wav',
  punch: 'punch.wav',
  swing: 'swing.wav',
  gun: 'gunshot.wav',
  splash: 'splash.wav',
};

export type AudioCue = 'door' | 'checkpoint' | 'result' | 'horn' | 'swing' | 'punch' | 'gun' | 'splash';
export type CueEvent = {type: AudioCue; id: number};

type Sample = keyof typeof assets;
const footsteps = ['step1', 'step2', 'step4', 'step3'] as const;
const tileSteps = ['tile1', 'tile2'] as const;
type Track = {source: AudioBufferSourceNode; gain: GainNode};
type AudioState = {
  driving: boolean;
  vehicleMode: VehicleMode;
  boosting: boolean;
  speed: number;
  pace: number;
  steps: number;
  paused: boolean;
  muted: boolean;
  indoors: boolean;
};

type Mixer = {
  context: AudioContext;
  samples: Partial<Record<Sample, AudioBuffer>>;
  tracks: Set<Track>;
  engine: Track | null;
  engineSample: 'engine' | 'rotor';
  boost: Track | null;
  cue: Track | null;
  steps: number;
};

function play(mixer: Mixer, name: Sample, volume: number, loop = false, rate = 1): Track | null {
  const buffer = mixer.samples[name];
  if (!buffer) return null;
  const source = mixer.context.createBufferSource();
  const gain = mixer.context.createGain();
  gain.gain.value = volume;
  source.buffer = buffer;
  source.loop = loop;
  source.playbackRate.value = rate;
  source.connect(gain);
  gain.connect(mixer.context.destination);
  const track = {source, gain};
  mixer.tracks.add(track);
  if (!loop) {
    source.onEnded = () => {
      stop(mixer, track, false);
    };
  }
  source.start();
  return track;
}

function stop(mixer: Mixer, track: Track | null, stopSource = true) {
  if (!track || !mixer.tracks.delete(track)) return;
  track.source.onEnded = null;
  if (stopSource) track.source.stop();
  track.source.disconnect();
  track.gain.disconnect();
}

function synchronize(mixer: Mixer, state: AudioState) {
  const stepped = state.steps !== mixer.steps;
  mixer.steps = state.steps;
  if (state.paused || state.muted) {
    for (const track of mixer.tracks) stop(mixer, track);
    mixer.engine = null;
    mixer.boost = null;
    mixer.cue = null;
    return;
  }
  if (state.driving) {
    const sample = state.vehicleMode === 'air' ? 'rotor' : 'engine';
    if (sample !== mixer.engineSample) {
      stop(mixer, mixer.engine);
      mixer.engine = null;
      mixer.engineSample = sample;
    }
    mixer.engine ??= play(mixer, sample, 0.2, true);
    const speed = Math.abs(state.speed);
    const gearStart = speed >= 23 ? 23 : speed >= 14 ? 14 : speed >= 7 ? 7 : 0;
    const rpm = 0.9 + Math.min(1.55, 0.145 * (speed - gearStart) + gearStart * 0.021);
    mixer.engine?.source.playbackRate.setTargetAtTime(sample === 'rotor' ? 0.97 + speed * 0.003 : rpm, mixer.context.currentTime, 0.12);
    mixer.engine?.gain.gain.setTargetAtTime(0.20 + Math.min(speed / 85, 0.25), mixer.context.currentTime, 0.12);
  } else {
    stop(mixer, mixer.engine);
    mixer.engine = null;
  }
  if (state.driving && state.vehicleMode === 'road' && state.boosting) {
    mixer.boost ??= play(mixer, 'nitro', 0.16, true);
  } else {
    stop(mixer, mixer.boost);
    mixer.boost = null;
  }
  if (stepped && !state.driving && state.pace >= 0.10) {
    const samples = state.indoors ? tileSteps : footsteps;
    const effort = Math.min(1, state.pace / 6.2);
    const rate = 0.95 + effort * 0.16 + (state.steps % 2) * 0.035;
    play(mixer, samples[state.steps % samples.length], 0.24 + effort * 0.15, false, rate);
  }
}

function playCue(mixer: Mixer, cue: AudioCue) {
  if (cue === 'gun') {
    play(mixer, 'gun', 0.24);
    return;
  }
  stop(mixer, mixer.cue);
  mixer.cue = play(mixer, cue === 'door' ? 'latch' : cue === 'result' ? 'checkpoint' : cue, 0.32);
}

async function decodeBundledSound(name: Sample) {
  const encoded = await readFileAssets(`open-city/${assets[name]}`, 'base64');
  const {words, sigBytes} = Base64.parse(encoded);
  const bytes = new Uint8Array(sigBytes);
  for (let index = 0; index < sigBytes; index += 1) {
    bytes[index] = words[index >>> 2] >>> (24 - (index % 4) * 8);
  }
  return decodeAudioData(bytes.buffer);
}

export function useGameAudio(state: AudioState, cue: CueEvent | null) {
  const sound = useRef<Mixer | null>(null);
  const latest = useRef(state);
  const consumed = useRef(0);
  const {driving, vehicleMode, boosting, speed, pace, steps, paused, muted, indoors} = state;

  useEffect(() => {
    let disposed = false;
    let context: AudioContext | undefined;
    async function load() {
      const samples: Mixer['samples'] = {};
      await Promise.all((Object.keys(assets) as Sample[]).map(async name => {
        try {
          samples[name] = await decodeBundledSound(name);
        } catch (error) {
          if (__DEV__) console.warn(`Open City could not load ${name} audio.`, error);
        }
      }));
      if (disposed) return;
      try {
        context = new AudioContext();
        const mixer: Mixer = {context, samples, tracks: new Set(), engine: null, engineSample: 'engine',
          boost: null, cue: null, steps: latest.current.steps};
        sound.current = mixer;
        synchronize(mixer, latest.current);
      } catch (error) {
        if (__DEV__) console.warn('Open City audio could not start.', error);
      }
    }
    load();
    return () => {
      disposed = true;
      if (sound.current) {
        for (const track of sound.current.tracks) stop(sound.current, track);
      }
      sound.current = null;
      context?.close().catch(() => {});
    };
  }, []);

  useEffect(() => {
    latest.current = {driving, vehicleMode, boosting, speed, pace, steps, paused, muted, indoors};
    if (sound.current) synchronize(sound.current, latest.current);
  }, [driving, vehicleMode, boosting, speed, pace, steps, paused, muted, indoors]);

  useEffect(() => {
    if (!cue || cue.id <= consumed.current) return;
    consumed.current = cue.id;
    if (sound.current && !muted && (!paused || cue.type === 'result')) playCue(sound.current, cue.type);
  }, [cue, paused, muted]);
}
