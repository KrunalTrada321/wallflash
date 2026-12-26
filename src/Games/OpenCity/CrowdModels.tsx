import React, {memo, useEffect} from 'react';
import {useModel, type FilamentAsset} from 'react-native-filament';

const SOURCES: number[] = [
  require('../../assets/game/open-city/scene/pedestrian-npc-01.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-02.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-03.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-04.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-05.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-06.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-07.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-08.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-09.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-10.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-11.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-12.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-13.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-14.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-15.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-16.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-17.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-18.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-19.glb'),
  require('../../assets/game/open-city/scene/pedestrian-npc-20.glb'),
];
export const CROWD_MODEL_COUNT = SOURCES.length;
export const CROWD_COPIES = 2;
export const CROWD_CAPACITY = CROWD_MODEL_COUNT * CROWD_COPIES;
export const VISIBLE_CROWD_LIMIT = 18;
const INSTANCES = {instanceCount: CROWD_COPIES, addToScene: false, shouldReleaseSourceData: false};
type Props = {onAsset: (index: number, asset: FilamentAsset | undefined) => void};

function CrowdModel({index, onAsset}: Props & {index: number}) {
  const model = useModel(SOURCES[index], INSTANCES);
  const asset = model.state === 'loaded' ? model.asset : undefined;
  useEffect(() => {onAsset(index, asset);}, [index, asset, onAsset]);
  return null;
}

const CrowdModels = memo(function CrowdModels({onAsset}: Props) {
  return <>{SOURCES.map((_, index) => <CrowdModel key={index} index={index} onAsset={onAsset} />)}</>;
});

export default CrowdModels;
