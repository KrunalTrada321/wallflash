import {useMemo} from 'react';
import {useModel, type FilamentAsset, type NameComponentManager} from 'react-native-filament';

const DOG = require('../../assets/game/open-city/scene/city_dog.glb');
const CAT = require('../../assets/game/open-city/scene/city_cat.glb');
const HORSE = require('../../assets/game/open-city/scene/city_horse.glb');
const RABBIT = require('../../assets/game/open-city/scene/city_rabbit.glb');

export const ANIMAL_ROUTES = [
  {x: -96, z: 199, width: 3.6, depth: 1.1, pace: .40, phase: .7, hops: false},
  {x: -105, z: 10, width: 2.8, depth: .75, pace: .37, phase: 1.9, hops: false},
  {x: -533, z: -29, width: 6, depth: 2.6, pace: .24, phase: 2.5, hops: false},
  {x: 38, z: 32, width: 3, depth: 1.7, pace: .29, phase: .1, hops: true},
] as const;

export function animalPose(route: typeof ANIMAL_ROUTES[number], time: number) {
  'worklet';
  const phase = Math.PI * 2 * time * 1.8;
  const motion = route.hops ? time - Math.sin(phase) / (Math.PI * 3.6) : time;
  const angle = motion * route.pace + route.phase;
  const sin = Math.sin(angle), cos = Math.cos(angle);
  return {
    x: route.x + sin * route.width,
    z: route.z + cos * route.depth,
    yaw: Math.atan2(cos * route.width, -sin * route.depth),
    lift: route.hops ? (1 - Math.cos(phase)) * .055 : 0,
  };
}

function actor(asset: FilamentAsset | undefined, names: NameComponentManager) {
  if (!asset) return null;
  const rootEntity = asset.getRoot();
  const instance = asset.getAssetInstances()[0];
  const animator = instance?.createAnimator(names);
  for (let clip = 0; animator && clip < animator.getAnimationCount(); clip += 1) {
    if (animator.getAnimationName(clip).endsWith('|Walk')) {
      return {asset, rootEntity, walk: {animator, clip, duration: animator.getAnimationDuration(clip)}};
    }
  }
  return {asset, rootEntity, walk: null};
}

export function useCityAnimals(names: NameComponentManager) {
  const dog = useModel(DOG, {addToScene: false});
  const cat = useModel(CAT, {addToScene: false});
  const horse = useModel(HORSE, {addToScene: false});
  const rabbit = useModel(RABBIT, {addToScene: false});
  const dogAsset = dog.state === 'loaded' ? dog.asset : undefined;
  const catAsset = cat.state === 'loaded' ? cat.asset : undefined;
  const horseAsset = horse.state === 'loaded' ? horse.asset : undefined;
  const rabbitAsset = rabbit.state === 'loaded' ? rabbit.asset : undefined;
  return useMemo(() => [dogAsset, catAsset, horseAsset, rabbitAsset].map(asset => actor(asset, names)),
    [dogAsset, catAsset, horseAsset, rabbitAsset, names]);
}
