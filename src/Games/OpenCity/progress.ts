import {MMKV} from 'react-native-mmkv';
import city from './waterfront.json';
import expansion from './expansion.json';
import {DELIVERY_REWARD, DELIVERY_SECONDS, HARBOR_REWARD, MAX_ENGINE_LEVEL, northEdge, type HarborStage} from './simulation';
import {CAMPAIGN, MISSION_IDS, VEHICLE_IDS, VEHICLES, type MissionId, type Parking, type VehicleId} from './campaign';
import {OUTFIT_IDS, OUTFITS, type OutfitId} from './outfits';
import {isPlane} from './airportDistrict';

export type ActiveJob = {id: MissionId; attempt: number; checkpoint: number; remaining: number};
type Receipt = {id: string; description: string; coins: number};
export type OwnedPickup = Parking & {vehicle: VehicleId};
export const AD_COINS = 100;
export const AD_DAILY_LIMIT = 3;

export type Progress = {
  version: 1;
  cash: number;
  arcadeBest: number;
  deliveries: number;
  engineLevel: number;
  bestSeconds: number | null;
  lastSuccessfulAttempt: number;
  muted: boolean;
  harborStage: HarborStage;
  graphics: 'balanced' | 'performance';
  completed: MissionId[];
  records: Partial<Record<MissionId, number>>;
  medals: MissionId[];
  owned: VehicleId[];
  ownedOutfits: OutfitId[];
  equippedOutfit: OutfitId;
  history: Receipt[];
  receivedAds: string[];
  adDay: string;
  adCount: number;
  activeJob: ActiveJob | null;
  pickup: OwnedPickup | null;
};

export const initialProgress: Progress = {
  version: 1,
  cash: 0,
  arcadeBest: 0,
  deliveries: 0,
  engineLevel: 0,
  bestSeconds: null,
  lastSuccessfulAttempt: 0,
  muted: false,
  harborStage: 'pickup',
  graphics: 'balanced',
  completed: [],
  records: {},
  medals: [],
  owned: ['ferrari'],
  ownedOutfits: ['original'],
  equippedOutfit: 'original',
  history: [],
  receivedAds: [],
  adDay: '',
  adCount: 0,
  activeJob: null,
  pickup: null,
};

export type SavedLocation = {x: number; z: number; yaw: number; walking: boolean; vehicle: VehicleId; altitude: number};
const LOCATION_KEY = 'location';
const PROGRESS_KEY = 'progress';
const RETIRED_BIKE_PRICES = new Map([['scooter', 450], ['naked', 650], ['cruiser', 750]]);
let storage: MMKV | undefined;

function getStorage() {
  storage ??= new MMKV({id: 'wallflash.open-city'});
  return storage;
}

function unsignedInteger(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function decodeProgress(raw: string | undefined, graphics: Progress['graphics'] = 'balanced'): Progress {
  const defaults = graphics === initialProgress.graphics ? initialProgress : {...initialProgress, graphics};
  if (!raw) {
    return defaults;
  }
  try {
    const saved = JSON.parse(raw) as Partial<Progress> | null;
    if (!saved || (saved.version !== undefined && saved.version !== 1)) {
      return defaults;
    }
    const best = saved.bestSeconds;
    const completed = Array.isArray(saved.completed) ? MISSION_IDS.filter(id => saved.completed?.includes(id)) : [];
    if (saved.completed === undefined && saved.harborStage === 'complete') completed.push('handoff');
    if (saved.completed === undefined && unsignedInteger(saved.deliveries) > 0) completed.push('checkpoint');
    const owned = VEHICLE_IDS.filter(id => id === 'ferrari' || Array.isArray(saved.owned) && saved.owned.includes(id));
    const retiredBikeRefund = Array.isArray(saved.owned)
      ? [...new Set(saved.owned)].reduce((total, id) => total + (RETIRED_BIKE_PRICES.get(id) ?? 0), 0) : 0;
    const ownedOutfits = OUTFIT_IDS.filter(id => id === 'original' ||
      Array.isArray(saved.ownedOutfits) && saved.ownedOutfits.includes(id));
    const active = saved.activeJob;
    const pickup = saved.pickup;
    const records: Progress['records'] = {};
    for (const id of MISSION_IDS) {
      const time = saved.records?.[id] ?? (id === 'checkpoint' ? best : null);
      if (typeof time === 'number' && time > 0 && time <= CAMPAIGN[id].seconds) records[id] = time;
    }
    return {
      version: 1,
      cash: Math.min(Number.MAX_SAFE_INTEGER, unsignedInteger(saved.cash) + retiredBikeRefund),
      arcadeBest: unsignedInteger(saved.arcadeBest),
      deliveries: unsignedInteger(saved.deliveries),
      engineLevel: Math.min(MAX_ENGINE_LEVEL, unsignedInteger(saved.engineLevel)),
      bestSeconds: typeof best === 'number' && best > 0 && best <= DELIVERY_SECONDS ? best : null,
      lastSuccessfulAttempt: unsignedInteger(saved.lastSuccessfulAttempt),
      muted: saved.muted === true,
      harborStage: saved.harborStage === 'drive' || saved.harborStage === 'handoff' || saved.harborStage === 'complete'
        ? saved.harborStage : 'pickup',
      graphics: saved.graphics === 'performance' || saved.graphics === 'balanced' ? saved.graphics : graphics,
      completed,
      records,
      medals: Array.isArray(saved.medals) ? MISSION_IDS.filter(id => saved.medals?.includes(id)) : [],
      owned,
      ownedOutfits,
      equippedOutfit: saved.equippedOutfit && ownedOutfits.includes(saved.equippedOutfit)
        ? saved.equippedOutfit : 'original',
      history: Array.isArray(saved.history) ? saved.history.filter(entry => entry && typeof entry.id === 'string' &&
        typeof entry.description === 'string' && Number.isSafeInteger(entry.coins)).slice(0, 14) : [],
      receivedAds: Array.isArray(saved.receivedAds) ? saved.receivedAds.filter(id => typeof id === 'string') : [],
      adDay: typeof saved.adDay === 'string' ? saved.adDay : '',
      adCount: Math.min(AD_DAILY_LIMIT, unsignedInteger(saved.adCount)),
      activeJob: active && MISSION_IDS.includes(active.id) && unsignedInteger(active.attempt) > 0 &&
        active.checkpoint >= 0 && (active.id === 'handoff' || active.checkpoint < CAMPAIGN[active.id].objectives.length) &&
        Number.isInteger(active.checkpoint) && Number.isFinite(active.remaining)
        ? {...active, remaining: Math.max(0, Math.min(CAMPAIGN[active.id].seconds, active.remaining))} : null,
      pickup: pickup && !isPlane(pickup.vehicle) && owned.includes(pickup.vehicle) &&
        [pickup.x, pickup.z, pickup.yaw].every(Number.isFinite) &&
        pickup.x >= expansion.westLimit && pickup.x <= expansion.eastLimit &&
        pickup.z >= northEdge(pickup.x) && pickup.z <= city.bounds.south ? pickup : null,
    };
  } catch {
    return defaults;
  }
}

export function decodeLocation(raw: string | undefined): SavedLocation | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as SavedLocation;
    if (!value || ![value.x, value.z, value.yaw, value.altitude].every(Number.isFinite) ||
      value.x < expansion.westLimit || value.x > expansion.eastLimit || value.z < northEdge(value.x) || value.z > city.bounds.south ||
      value.altitude < 0 || value.altitude > 65 ||
      typeof value.walking !== 'boolean') return null;
    if (RETIRED_BIKE_PRICES.has(value.vehicle)) return {...value, vehicle: 'ferrari', walking: true, altitude: 0};
    if (isPlane(value.vehicle) || !VEHICLE_IDS.includes(value.vehicle)) return null;
    return value;
  } catch { return null; }
}

export function readLocation() { return decodeLocation(getStorage().getString(LOCATION_KEY)); }
export function saveLocation(location: SavedLocation) { getStorage().set(LOCATION_KEY, JSON.stringify(location)); }

export function readProgress(graphics: Progress['graphics'] = 'balanced'): Progress {
  return decodeProgress(getStorage().getString(PROGRESS_KEY), graphics);
}

export function saveProgress(progress: Progress) {
  getStorage().set(PROGRESS_KEY, JSON.stringify(progress));
}

export function watchProgress(onChange: (progress: Progress) => void, graphics: Progress['graphics'], shouldRead = () => true) {
  const store = getStorage();
  return store.addOnValueChangedListener(key => {
    if (key === PROGRESS_KEY && shouldRead()) onChange(decodeProgress(store.getString(key), graphics));
  });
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

export function recordHarborProgress(progress: Progress, stage: HarborStage): Progress {
  const order: readonly HarborStage[] = ['pickup', 'drive', 'handoff', 'complete'];
  if (order.indexOf(stage) <= order.indexOf(progress.harborStage)) return progress;
  const advanced = {...progress, harborStage: stage};
  if (stage !== 'complete' || progress.completed.includes('handoff')) return advanced;
  return appendReceipt({...advanced, completed: [...progress.completed, 'handoff']},
    {id: 'first-handoff', description: 'Harbor Handoff', coins: HARBOR_REWARD});
}

function appendReceipt(progress: Progress, receipt: Receipt): Progress {
  return {...progress, cash: progress.cash + receipt.coins, history: [receipt, ...progress.history].slice(0, 14)};
}

export function finishJob(progress: Progress, id: MissionId, attempt: number, time: number): Progress {
  if (attempt <= progress.lastSuccessfulAttempt) return progress;
  const first = !progress.completed.includes(id);
  const mission = CAMPAIGN[id];
  const medal = mission.seconds > 0 && time <= mission.seconds * 0.67 && !progress.medals.includes(id);
  const next = {
    ...progress, activeJob: null, lastSuccessfulAttempt: attempt,
    completed: first ? [...progress.completed, id] : progress.completed,
    harborStage: id === 'handoff' ? 'complete' as const : progress.harborStage,
    deliveries: progress.deliveries + (id === 'checkpoint' ? 1 : 0),
    bestSeconds: id === 'checkpoint' ? Math.min(progress.bestSeconds ?? time, time) : progress.bestSeconds,
    records: mission.seconds > 0 ? {...progress.records, [id]: Math.min(progress.records[id] ?? time, time)} : progress.records,
    medals: medal ? [...progress.medals, id] : progress.medals,
  };
  const paid = appendReceipt(next, {
    id: first ? 'first-' + id : 'run-' + attempt,
    description: mission.name,
    coins: first ? mission.reward : id === 'checkpoint' ? 35 : Math.round(mission.reward / 4),
  });
  return medal ? appendReceipt(paid, {id: 'medal-' + id, description: mission.name + ' time medal', coins: 25}) : paid;
}

export function purchaseVehicle(progress: Progress, id: VehicleId): Progress {
  if (isPlane(id)) return progress;
  const vehicle = VEHICLES[id];
  if (progress.owned.includes(id) || progress.cash < vehicle.price ||
    vehicle.unlock && !progress.completed.includes(vehicle.unlock)) return progress;
  return appendReceipt({...progress, owned: [...progress.owned, id]},
    {id: 'buy-' + id, description: vehicle.name, coins: -vehicle.price});
}

export function purchaseOutfit(progress: Progress, id: OutfitId): Progress {
  const outfit = OUTFITS[id];
  if (progress.ownedOutfits.includes(id) || progress.cash < outfit.price) return progress;
  return appendReceipt({...progress, ownedOutfits: [...progress.ownedOutfits, id]},
    {id: 'outfit-' + id, description: outfit.name, coins: -outfit.price});
}

export function equipOutfit(progress: Progress, id: OutfitId): Progress {
  if (progress.equippedOutfit === id || !progress.ownedOutfits.includes(id)) return progress;
  return {...progress, equippedOutfit: id};
}

export function creditRewardedAd(progress: Progress, day: string, id: string): Progress {
  if (progress.receivedAds.includes(id)) return progress;
  const count = progress.adDay === day ? progress.adCount : 0;
  if (count >= AD_DAILY_LIMIT || day < progress.adDay) return progress;
  return appendReceipt({...progress, adDay: day, adCount: count + 1, receivedAds: [...progress.receivedAds, id]},
    {id: 'ad-' + id, description: 'Rewarded ad', coins: AD_COINS});
}

export function enginePrice(level: number) {
  return DELIVERY_REWARD + level * 60;
}

export function buyEngineUpgrade(progress: Progress): Progress {
  const price = enginePrice(progress.engineLevel);
  if (progress.engineLevel >= MAX_ENGINE_LEVEL || progress.cash < price) {
    return progress;
  }
  const level = progress.engineLevel + 1;
  return appendReceipt({...progress, engineLevel: level},
    {id: 'engine-' + level, description: 'Engine upgrade Lv. ' + level, coins: -price});
}
