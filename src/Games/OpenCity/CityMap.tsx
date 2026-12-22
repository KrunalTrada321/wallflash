import React, {memo, useEffect, useMemo, useRef, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {runOnJS, useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming, type SharedValue} from 'react-native-reanimated';
import Ionicons from 'react-native-vector-icons/Ionicons';
import Svg, {Circle, G, Line, Path, Polyline, Rect, Text as MapText} from 'react-native-svg';
import type {GameHud} from './CityScene';
import city from './waterfront.json';
import highlands from './highlands.json';
import expansion from './expansion.json';
import bikeTraffic from './bikeTraffic.json';
import {airport, districtMall, runways} from './airportDistrict';
import {LANDMARKS, type Waypoint, type WorldPoint} from './navigation';
import {AIR_PADS, CAMPAIGN, DEPOT, ISLAND, PUBLIC_HELIPAD, type MissionId} from './campaign';

const {west, east, north, south} = city.bounds;
const northGround = expansion.northGround;
const CITY_BOUNDS = {x: expansion.westLimit - 7, z: northGround.north - 7,
  width: expansion.eastLimit - expansion.westLimit + 14, height: south - northGround.north + 14};
const MALL_BOUNDS = {x: city.harbor.mall.west - 3, z: city.harbor.mall.north - 3, width: 51, height: 28};
const MALL_WIDTH = city.harbor.mall.east - city.harbor.mall.west;
const MALL_DEPTH = city.harbor.mall.south - city.harbor.mall.north;
type MapBounds = typeof CITY_BOUNDS;
export type MapViewport = {scale: number; x: number; y: number};
type MissionMarker = Waypoint & {id: MissionId; locked: boolean; completed: boolean; reward: number; record?: number; medal: boolean};
const AnimatedMapGroup = Animated.createAnimatedComponent(G<{matrix?: number[]}>);
const MAX_ZOOM = 8;
const roadEnd = 75;
const roads = [
  ...city.streetsX.map(x => `M ${x} ${north} V ${city.coast.startZ}`),
  ...city.streetsZ.map(z => `M ${west} ${z} H ${roadEnd}`),
  city.coast.road.map(({x, z}, index) => `${index ? 'L' : 'M'} ${x} ${z}`).join(' '),
].join(' ');
const mapBuildings = city.buildings.filter(({width, depth}) => width * depth >= 190);
const footprints = (style: string) => mapBuildings.filter(building => building.style === style)
  .map(({x, z, width, depth}) => `M ${x - width / 2} ${z - depth / 2} h ${width} v ${depth} h ${-width} Z`).join(' ');
const glassBlocks = footprints('glass');
const masonryBlocks = footprints('deco');
const relief = [4, 12, 24, 36].map((minimum, band, levels) => highlands.heights.slice(0, -1).flatMap((row, j) =>
  row.slice(0, -1).flatMap((height, i) => height >= minimum && height < (levels[band + 1] ?? Infinity)
    ? [`M ${highlands.west + i * highlands.step} ${highlands.north + j * highlands.step} h ${highlands.step} v ${highlands.step} h ${-highlands.step} Z`] : []),
).join(' '));
const VEHICLE_PLACES: Waypoint[] = [
  PUBLIC_HELIPAD,
  {...DEPOT, id: 'depot', name: 'West Depot', icon: 'car-sport-outline'},
  {...AIR_PADS[0], id: 'helipad', name: 'Harbor helipad', icon: 'airplane-outline'},
  {x: 81, z: 55, id: 'dock', name: 'Ferry docks', icon: 'boat-outline'},
  ...bikeTraffic.flatMap(({id, name, x, z}) => name ? [{x, z, id, name, icon: 'bicycle-outline'}] : []),
];
const INTERIOR_PLACES: Waypoint[] = city.harbor.activities;
const extensionRoads = expansion.roads.map(road => ({...road, line: road.points.map(({x, z}) => `${x},${z}`).join(' ')}));

const Streets = memo(function Streets({full}: {full: boolean}) {
  return (
    <>
      <Rect x={west} y={north} width={east - west} height={south - north} fill="#233c3b" />
      <Rect x={northGround.west} y={northGround.north} width={northGround.east - northGround.west}
        height={northGround.south - northGround.north} fill="#233c3b" />
      <Rect x={expansion.westLimit} y={north} width={west - expansion.westLimit} height={south - north} fill="#3a5346" />
      <Rect x={airport.west} y={airport.north} width={airport.east - airport.west} height={airport.south - airport.north}
        fill="#56696d" stroke="#93a5a7" strokeWidth={1} />
      {runways.map(runway => (
        <G key={runway.x}>
          <Rect x={runway.x - runway.width / 2} y={runway.north} width={runway.width} height={runway.south - runway.north}
            fill="#1d2832" />
          <Line x1={runway.x} x2={runway.x} y1={runway.north + 6} y2={runway.south - 6}
            stroke="#b7cbd7" strokeWidth={1} strokeDasharray="7 5" />
        </G>
      ))}
      <Rect x={districtMall.west} y={districtMall.north} width={districtMall.east - districtMall.west}
        height={districtMall.south - districtMall.north} fill="#506d87" stroke="#b8cfe3" strokeWidth={1.2} />
      <Rect x={expansion.bridge.west} y={expansion.bridge.north}
        width={expansion.bridge.east - expansion.bridge.west} height={expansion.bridge.south - expansion.bridge.north} fill="#9b9e91" />
      <Rect x={expansion.island.west} y={expansion.island.north}
        width={expansion.island.east - expansion.island.west} height={expansion.island.south - expansion.island.north}
        fill="#526846" stroke="#9ba883" strokeWidth={1.2} />
      {relief.map((path, i) => <Path key={i} d={path} fill="#78926a" fillOpacity={0.18 + i * 0.15} />)}
      {city.districts.map(district => (
        <Rect key={district.name} x={district.minX} y={district.minZ}
          width={district.maxX - district.minX} height={district.maxZ - district.minZ} rx={2} fill="#2e4746" />
      ))}
      {city.parks.map(({x, z, width, depth}) => (
        <G key={`park-${x}/${z}`}>
          <Rect x={x - width / 2} y={z - depth / 2} width={width} height={depth} rx={1.5} fill="#3a624c" />
          <Path d={`M ${x - width / 2} ${z} h ${width} M ${x} ${z - depth / 2} v ${depth}`}
            stroke="#7c9d74" strokeWidth={0.8} />
        </G>
      ))}
      <Rect x={71} y={north} width={east - 71} height={city.coast.startZ - north} fill="#576057" />
      <Rect x={city.coast.beach.west} y={city.coast.beach.north} width={city.coast.beach.east - city.coast.beach.west}
        height={city.coast.beach.south - city.coast.beach.north} fill="#978563" />
      <Rect x={ISLAND.west} y={ISLAND.north} width={ISLAND.east - ISLAND.west}
        height={ISLAND.south - ISLAND.north} rx={3} fill="#3a624c" stroke="#92a891" strokeWidth={1} />
      {AIR_PADS.map(({x, z}) => <Rect key={x} x={x - 2.5} y={z - 2.5} width={5} height={5}
        fill="#b4e2d9" stroke="#396b67" strokeWidth={0.8} />)}
      {[east, east + 4, east + 10, east + 18, east + 30].map(x => (
        <Line key={x} x1={x} x2={x} y1={north} y2={south} stroke="#4a838c" strokeOpacity={x === east ? 0.9 : 0.35} />
      ))}
      <Path d={roads} fill="none" stroke="#152b2e" strokeWidth={city.roadWidth + 2} />
      <Path d={roads} fill="none" stroke="#647673" strokeWidth={city.roadWidth} />
      <Path d={roads} fill="none" stroke="#bbaf8b" strokeOpacity={0.55} strokeWidth={0.65} strokeDasharray="2 3" />
      {highlands.roads.map(road => (
        <Polyline key={road.id} points={road.points.map(({x, z}) => `${x},${z}`).join(' ')}
          fill="none" stroke="#8d927d" strokeWidth={road.width} strokeLinejoin="round" />
      ))}
      {extensionRoads.map(road => (
        <G key={road.id}>
          <Polyline points={road.line} fill="none" stroke="#203635" strokeWidth={road.width + 2} strokeLinejoin="round" />
          <Polyline points={road.line} fill="none" stroke="#718281" strokeWidth={road.width} strokeLinejoin="round" />
          <Polyline points={road.line} fill="none" stroke="#dbcc98" strokeWidth={0.75} strokeDasharray="3 4" />
        </G>
      ))}
      <Path d={glassBlocks} fill="#45646b" stroke="#203637" strokeWidth={0.65} />
      <Path d={masonryBlocks} fill="#52645c" stroke="#203637" strokeWidth={0.65} />
      <Rect x={city.harbor.mall.west} y={city.harbor.mall.north} width={MALL_WIDTH}
        height={MALL_DEPTH} rx={1} fill="#547d79" stroke="#a3cebc" strokeWidth={0.6} />
      {[...LANDMARKS, ...VEHICLE_PLACES].map(place => (
        <Circle key={place.id} cx={place.x} cy={place.z} r={2.1} fill="#f0cf96" stroke="#17333a" strokeWidth={0.7} />
      ))}
      <Rect x={PUBLIC_HELIPAD.x - 4.2} y={PUBLIC_HELIPAD.z - 4.2} width={8.4} height={8.4}
        rx={1.6} fill="#a7f6e2" stroke="#214852" strokeWidth={0.8} />
      <MapText x={PUBLIC_HELIPAD.x} y={PUBLIC_HELIPAD.z + 1.7} textAnchor="middle" fontSize={5.1}
        fontWeight="900" fill="#174348">H</MapText>
      {full && (
        <>
          {city.districts.map(({name, minX, maxX, minZ, maxZ}) => (
            <MapText key={name} x={(minX + maxX) / 2} y={(minZ + maxZ) / 2 + 2}
              textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#eff4e8"
              stroke="#243c3c" strokeWidth={0.18}>{name}</MapText>
          ))}
          <MapText x={106} y={-8} textAnchor="middle" fontSize={5.5} letterSpacing={1.3} fill="#a3cad0"
            rotation={90} origin="106, -8">WATERFRONT</MapText>
          <MapText x={-483} y={-28} textAnchor="middle" fontSize={9} fontWeight="700" fill="#d9efd0">Cedar Loop</MapText>
          <MapText x={258} y={118} textAnchor="middle" fontSize={9} fontWeight="700" fill="#d9efd0">Eastbreak Island</MapText>
        </>
      )}
    </>
  );
});

function PlayerMarker() {
  return (
    <>
      <Circle r={5.4} fill="#172c32" opacity={0.9} />
      <Path d="M 0 -4.4 L 3.35 3.35 L 0 2 L -3.35 3.35 Z" fill="#f6fff7" />
    </>
  );
}

const CityLayers = memo(function CityLayers({hud, full = false, indoor = false, destination, path, missions, headingUp = false, drawStreets = true}: {
  hud: GameHud; full?: boolean; indoor?: boolean; destination: Waypoint | null; path: WorldPoint[]; headingUp?: boolean;
  missions: MissionMarker[]; drawStreets?: boolean;
}) {
  const bounds = indoor ? MALL_BOUNDS : CITY_BOUNDS;
  const marker = indoor ? 0.23 : 1;
  const end = path[path.length - 1] || destination;
  const upper = hud.upperFloor;
  const routeLine = useMemo(() => path.map(({x, z}) => `${x},${z}`).join(' '), [path]);
  return (
    <>
      {indoor ? (
        <G>
          <Rect x={bounds.x} y={bounds.z} width={bounds.width} height={bounds.height} fill="#142833" />
          <Rect x={city.harbor.mall.west} y={city.harbor.mall.north} width={MALL_WIDTH} height={MALL_DEPTH} fill="#32565a" />
          <Rect x={city.harbor.ramp.west} y={city.harbor.ramp.north}
            width={city.harbor.ramp.east - city.harbor.ramp.west} height={city.harbor.ramp.south - city.harbor.ramp.north} fill="#9e835d" />
          <Rect x={city.harbor.mall.west} y={city.harbor.ramp.south} width={MALL_WIDTH}
            height={city.harbor.mall.south - city.harbor.ramp.south} fill={upper ? '#62a396' : '#203941'} />
          {city.harbor.barriers.slice(0, 10).map(barrier => (
            <Rect key={`${barrier.x}/${barrier.z}`} x={barrier.x - barrier.width / 2}
              y={barrier.z - barrier.depth / 2} width={barrier.width} height={barrier.depth} fill="#92a8a5" />
          ))}
          <MapText x={31.5} y={-42} textAnchor="middle" fill="#e3eee6" fontSize={1.65}>Main atrium</MapText>
          <MapText x={33} y={-27.1} textAnchor="middle" fill="#e3eee6" fontSize={1.25}>Upper gallery</MapText>
          {INTERIOR_PLACES.map(place => (
            <G key={place.id}>
              <Circle cx={place.x} cy={place.z} r={0.76} fill={place.id === 'arcade' ? '#b7ffe2' : '#ffd29b'} />
              <MapText x={place.x} y={place.z - 1.2} textAnchor="middle" fill="#f2fff7" fontSize={1.32}>{place.name}</MapText>
            </G>
          ))}
        </G>
      ) : drawStreets && <Streets full={full} />}
      {!indoor && missions.map(mission => {
        if (!full && (mission.locked || mission.completed || Math.abs(hud.x - mission.x) > 85 || Math.abs(hud.z - mission.z) > 66)) return null;
        return <Circle key={mission.id} cx={mission.x} cy={mission.z} r={full ? 3.4 : 2.8}
          fill={mission.locked ? '#849295' : mission.completed ? '#7cd1a9' : '#ffd784'} stroke="#122d34" strokeWidth={0.9} />;
      })}
      {end && (!indoor || path.length > 0 || destination?.id === 'counter') && (
        <>
          {path.length > 1 && <Polyline points={routeLine} fill="none"
            stroke="#8eebbf" strokeWidth={1.9 * marker} strokeLinejoin="round" opacity={0.9} />}
          <Circle cx={end.x} cy={end.z} r={3.55 * marker} fill="#8eebbf" stroke="#16342e" strokeWidth={marker} />
        </>
      )}
      {hud.walking && !indoor && (
        <Circle cx={hud.carX} cy={hud.carZ} r={3.15} fill="#f4947d" stroke="#402c29" strokeWidth={0.95} />
      )}
      {!indoor && hud.personalParking && (
        <Circle cx={hud.personalParking.x} cy={hud.personalParking.z} r={3.15}
          fill="#dbc0ff" stroke="#392352" strokeWidth={0.95} />
      )}
      {!headingUp && <G transform={`translate(${hud.x}, ${hud.z}) rotate(${180 - hud.yaw * 180 / Math.PI}) scale(${marker})`}>
        <PlayerMarker />
      </G>}
    </>
  );
});

type MapData = {hud: GameHud; destination: Waypoint | null; path: WorldPoint[]; missions: MissionMarker[]};

const WALKING_MAP = {x: -83, z: -48, width: 166, height: 80};
const DRIVING_MAP = {x: -117, z: -69, width: 234, height: 114};
// Leave room for the rotated driving viewport, movement between HUD updates, and tile changes.
const STREET_TILE_SIZE = 448;
const STREET_TILE_STEP = 128;

const MinimapStreets = memo(function MinimapStreets({centerX, centerZ, size, mapX, mapZ, heading, displayScale, streetScale, verticalOffset}: {
  centerX: number; centerZ: number; size: {width: number; height: number};
  mapX: SharedValue<number>; mapZ: SharedValue<number>; heading: SharedValue<number>;
  displayScale: number; streetScale: number; verticalOffset: number;
}) {
  const tileSize = STREET_TILE_SIZE * streetScale;
  // Transform the native view so Android can reuse the static SVG's bitmap.
  const position = useAnimatedStyle(() => {
    const cos = Math.cos(heading.value);
    const sin = Math.sin(heading.value);
    const dx = (centerX - mapX.value) * displayScale;
    const dz = (centerZ - mapZ.value) * displayScale;
    return {transform: [
      {translateX: dx * cos - dz * sin},
      {translateY: dx * sin + dz * cos},
      {rotate: `${heading.value}rad`},
      {scale: displayScale / streetScale},
    ]};
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.streetTile, {
      left: (size.width - tileSize) / 2, top: (size.height - tileSize) / 2 + verticalOffset,
      width: tileSize, height: tileSize,
    }, position]}>
      <Svg width="100%" height="100%"
        viewBox={`${centerX - STREET_TILE_SIZE / 2} ${centerZ - STREET_TILE_SIZE / 2} ${STREET_TILE_SIZE} ${STREET_TILE_SIZE}`}>
        <Streets full={false} />
      </Svg>
    </Animated.View>
  );
});

export function Minimap({hud, destination, path, missions, open}: MapData & {open: () => void}) {
  const indoor = hud.insideMall;
  const [size, setSize] = useState({width: 0, height: 0});
  const headingTarget = useRef(hud.yaw - Math.PI);
  const heading = useSharedValue(headingTarget.current);
  const mapX = useSharedValue(hud.x);
  const mapZ = useSharedValue(hud.z);
  useEffect(() => {
    const turn = hud.yaw - Math.PI - headingTarget.current;
    headingTarget.current += Math.atan2(Math.sin(turn), Math.cos(turn));
    heading.value = withTiming(headingTarget.current, {duration: 160});
    mapX.value = withTiming(hud.x, {duration: 160});
    mapZ.value = withTiming(hud.z, {duration: 160});
  }, [heading, mapX, mapZ, hud.x, hud.z, hud.yaw]);
  const mapHeading = useAnimatedProps(() => {
    const cos = Math.cos(heading.value);
    const sin = Math.sin(heading.value);
    return {matrix: [cos, sin, -sin, cos, -mapX.value * cos + mapZ.value * sin, -mapX.value * sin - mapZ.value * cos]};
  });
  const northHeading = useAnimatedStyle(() => ({
    transform: [{rotate: `${heading.value}rad`}],
  }));
  const viewport = hud.walking ? WALKING_MAP : DRIVING_MAP;
  const viewBox = indoor ? `${MALL_BOUNDS.x} ${MALL_BOUNDS.z} ${MALL_BOUNDS.width} ${MALL_BOUNDS.height}`
    : `${viewport.x} ${viewport.z} ${viewport.width} ${viewport.height}`;
  const cachedStreets = !indoor && size.width > 0 && size.height > 0;
  const displayScale = Math.max(size.width / viewport.width, size.height / viewport.height);
  const streetScale = Math.max(size.width / WALKING_MAP.width, size.height / WALKING_MAP.height);
  const centerX = Math.round(hud.x / STREET_TILE_STEP) * STREET_TILE_STEP;
  const centerZ = Math.round(hud.z / STREET_TILE_STEP) * STREET_TILE_STEP;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Open full city map" onPress={open}
      style={({pressed}) => [styles.mini, pressed && styles.pressed]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={({nativeEvent: {layout: {width, height}}}) => {
        setSize(current => current.width === width && current.height === height ? current : {width, height});
      }}>
        {cachedStreets && <MinimapStreets centerX={centerX} centerZ={centerZ} size={size}
          mapX={mapX} mapZ={mapZ} heading={heading} displayScale={displayScale} streetScale={streetScale}
          verticalOffset={-(viewport.z + viewport.height / 2) * displayScale} />}
        <Svg width="100%" height="100%" viewBox={viewBox} preserveAspectRatio={indoor ? 'xMidYMid meet' : 'xMidYMid slice'}>
          {indoor ? <CityLayers hud={hud} full indoor destination={destination} path={path} missions={missions} /> : (
            <>
              <AnimatedMapGroup animatedProps={mapHeading}>
                <CityLayers hud={hud} destination={destination} path={path} missions={missions} headingUp drawStreets={!cachedStreets} />
              </AnimatedMapGroup>
              <PlayerMarker />
            </>
          )}
        </Svg>
      </View>
      <View pointerEvents="none" style={styles.compass}>
        {!indoor && <Animated.View style={northHeading}><Ionicons name="arrow-up" size={12} color="#eff8ee" /></Animated.View>}
        <Text style={styles.north}>N</Text>
      </View>
    </Pressable>
  );
}

function boundPan(offset: number, view: number, content: number, scale: number) {
  'worklet';
  const maximum = Math.max(0, (content * scale - view) / 2 + Math.min(view, 72));
  return Math.min(maximum, Math.max(-maximum, offset));
}

function MapButton({icon, label, action}: {icon: string; label: string; action: () => void}) {
  return (
    <Pressable onPress={action} style={styles.close} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={20} color="#eff8ee" />
    </Pressable>
  );
}

export function FullCityMap({hud, destination, path, missions, close, select, clear, savedView, remember}: MapData & {
  close: () => void; select: (point: Waypoint) => void; clear?: () => void;
  savedView: MapViewport | null; remember: (viewport: MapViewport) => void;
}) {
  const [indoor, setIndoor] = useState(hud.insideMall);
  const [selected, setSelected] = useState<MissionMarker | null>(null);
  const [view, setView] = useState({width: 0, height: 0});
  const positioned = useRef(false);
  const markerPoints = useMemo(() => indoor ? INTERIOR_PLACES : [...VEHICLE_PLACES, ...missions, ...LANDMARKS], [indoor, missions]);
  const selectMarker = React.useCallback((point: Waypoint) => {
    const job = missions.find(mission => mission.id === point.id);
    setSelected(job ?? null);
    if (!job) select(point);
  }, [missions, select]);
  const bounds = indoor ? MALL_BOUNDS : CITY_BOUNDS;
  const fit = Math.min(view.width / bounds.width, view.height / bounds.height) || 1;
  const width = bounds.width * fit;
  const height = bounds.height * fit;
  const scale = useSharedValue(savedView && !indoor ? savedView.scale : 1);
  const x = useSharedValue(savedView && !indoor ? savedView.x : 0);
  const y = useSharedValue(savedView && !indoor ? savedView.y : 0);
  const lastPinch = useSharedValue(1);
  const pinching = useSharedValue(false);
  // Transform SVG coordinates in the native canvas so zoom redraws the paths at screen resolution.
  const camera = useAnimatedProps(() => {
    const pixelsPerMetre = fit * scale.value;
    return {matrix: [pixelsPerMetre, 0, 0, pixelsPerMetre,
      view.width / 2 + x.value - (bounds.x + bounds.width / 2) * pixelsPerMetre,
      view.height / 2 + y.value - (bounds.z + bounds.height / 2) * pixelsPerMetre]};
  });

  const gesture = useMemo(() => {
    const pan = Gesture.Pan().maxPointers(1).minDistance(7).onChange(event => {
      if (pinching.value || event.numberOfPointers !== 1) return;
      x.value = boundPan(x.value + event.changeX, view.width, width, scale.value);
      y.value = boundPan(y.value + event.changeY, view.height, height, scale.value);
    }).onEnd(() => {
      if (!indoor) runOnJS(remember)({x: x.value, y: y.value, scale: scale.value});
    });
    const pinch = Gesture.Pinch().onStart(() => {
      pinching.value = true;
      lastPinch.value = 1;
    }).onUpdate(event => {
      const next = Math.max(1, Math.min(MAX_ZOOM, scale.value * event.scale / lastPinch.value));
      lastPinch.value = event.scale;
      const ratio = next / scale.value;
      const fx = event.focalX - view.width / 2;
      const fy = event.focalY - view.height / 2;
      x.value = boundPan(fx - (fx - x.value) * ratio, view.width, width, next);
      y.value = boundPan(fy - (fy - y.value) * ratio, view.height, height, next);
      scale.value = next;
    }).onFinalize(() => {
      pinching.value = false;
      if (!indoor) runOnJS(remember)({x: x.value, y: y.value, scale: scale.value});
    });
    const tap = Gesture.Tap().maxDistance(6).onEnd((event, success) => {
      if (!success || pinching.value) return;
      const mapX = bounds.x + bounds.width / 2 + (event.x - view.width / 2 - x.value) / (fit * scale.value);
      const mapZ = bounds.z + bounds.height / 2 + (event.y - view.height / 2 - y.value) / (fit * scale.value);
      if (mapX < bounds.x || mapX > bounds.x + bounds.width || mapZ < bounds.z || mapZ > bounds.z + bounds.height) return;
      let nearest = null as Waypoint | null;
      let distance = 14 / (fit * scale.value);
      for (const place of markerPoints) {
        const gap = Math.hypot(place.x - mapX, place.z - mapZ);
        if (gap < distance) {
          nearest = place;
          distance = gap;
        }
      }
      if (nearest) {
        runOnJS(selectMarker)(nearest);
        return;
      }
      if (!indoor) runOnJS(selectMarker)({id: 'pin', name: 'Dropped pin', icon: 'location-outline', x: mapX, z: mapZ});
    });
    return Gesture.Simultaneous(pinch, Gesture.Race(pan, tap));
  }, [bounds, fit, height, indoor, lastPinch, markerPoints, pinching, remember, scale, selectMarker, view, width, x, y]);

  function moveCamera(next: MapViewport) {
    scale.value = next.scale;
    x.value = boundPan(next.x, view.width, width, next.scale);
    y.value = boundPan(next.y, view.height, height, next.scale);
    if (!indoor) remember({x: x.value, y: y.value, scale: next.scale});
  }

  function zoom(factor: number) {
    const next = Math.min(MAX_ZOOM, Math.max(1, scale.value * factor));
    const ratio = next / scale.value;
    moveCamera({scale: next, x: x.value * ratio, y: y.value * ratio});
  }

  return (
    <View style={styles.full} accessibilityViewIsModal>
      <View style={styles.heading}>
        <Pressable onPress={close} style={styles.close} accessibilityRole="button" accessibilityLabel="Close city map">
          <Ionicons name="arrow-back" size={23} color="#eff8ee" />
        </Pressable>
        <Text style={styles.title}>{indoor ? `Harbor Galleria · ${hud.upperFloor ? 'Upper' : 'Ground'}` : 'City map'}</Text>
        {hud.insideMall && <MapButton icon={indoor ? 'map-outline' : 'business-outline'} label={indoor ? 'Show city map' : 'Show floor plan'}
          action={() => {scale.value = 1; x.value = 0; y.value = 0; setIndoor(!indoor);}} />}
        <MapButton icon="locate" label="Center on player" action={() => {
          const next = Math.max(indoor ? 1 : 1.55, scale.value);
          moveCamera({scale: next, x: (bounds.x + bounds.width / 2 - hud.x) * fit * next,
            y: (bounds.z + bounds.height / 2 - hud.z) * fit * next});
        }} />
        <MapButton icon="expand-outline" label="Fit map" action={() => moveCamera({scale: 1, x: 0, y: 0})} />
      </View>
      <View style={styles.mapBody}>
        <GestureDetector gesture={gesture}>
          <View style={styles.plan} collapsable={false} onLayout={event => {
            const {width: nextWidth, height: nextHeight} = event.nativeEvent.layout;
            if (!positioned.current && !savedView && !indoor && nextWidth > 0 && nextHeight > 0) {
              const fitted = Math.min(nextWidth / bounds.width, nextHeight / bounds.height);
              const initialZoom = Math.max(1, Math.min(MAX_ZOOM, nextWidth * .94 / (bounds.width * fitted)));
              scale.value = initialZoom;
              x.value = boundPan((bounds.x + bounds.width / 2 - hud.x) * fitted * initialZoom,
                nextWidth, bounds.width * fitted, initialZoom);
              y.value = boundPan((bounds.z + bounds.height / 2 - hud.z) * fitted * initialZoom,
                nextHeight, bounds.height * fitted, initialZoom);
              remember({scale: initialZoom, x: x.value, y: y.value});
            }
            positioned.current = true;
            setView(current => current.width === nextWidth && current.height === nextHeight ? current : {width: nextWidth, height: nextHeight});
          }}>
            {view.width > 0 && (
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <Svg width="100%" height="100%">
                  <AnimatedMapGroup animatedProps={camera}>
                    <CityLayers hud={hud} full indoor={indoor} destination={destination} missions={missions} path={path} />
                  </AnimatedMapGroup>
                </Svg>
              </View>
            )}
          </View>
        </GestureDetector>
        <View style={styles.zoom}>
          <MapButton icon="add" label="Zoom in" action={() => zoom(1.35)} />
          <MapButton icon="remove" label="Zoom out" action={() => zoom(1 / 1.35)} />
        </View>
      </View>
      {selected && !indoor && <View style={styles.missionDetail}>
        <Ionicons name={selected.icon} size={21} color="#ffd784" />
        <View style={styles.missionText}>
          <Text style={styles.titleSmall}>{selected.name}</Text>
          <Text numberOfLines={2} style={styles.legendLabel}>
            {selected.locked ? 'Complete ' + CAMPAIGN[CAMPAIGN[selected.id].after!].name :
              (selected.completed ? 'Replay available' : selected.reward + ' coins') + '  /  ' +
              CAMPAIGN[selected.id].district + (CAMPAIGN[selected.id].seconds ? '  /  ' + CAMPAIGN[selected.id].seconds + 's' : '') +
              (CAMPAIGN[selected.id].loaner ? '  /  Vehicle provided' : '') +
              (selected.record ? '  /  Best ' + selected.record.toFixed(1) + 's' : '')}
          </Text>
        </View>
        {!selected.locked && <Pressable accessibilityRole="button" style={styles.destination} onPress={() => {select(selected); close();}}>
          <Ionicons name="navigate-outline" color="#b5dfd0" size={15} />
          <Text style={styles.legendLabel}>Set route</Text>
        </Pressable>}
        <MapButton icon="close" label="Close mission details" action={() => setSelected(null)} />
      </View>}
      <View style={styles.destinations}>
        {destination && <Legend color="#8eebbf" label={destination.name} />}
        <ScrollView horizontal style={styles.markerList} contentContainerStyle={styles.markerContent}>
          {markerPoints.map(place => {
            const mission = missions.find(item => item.id === place.id);
            return <Pressable key={place.id} accessibilityRole="button" accessibilityLabel={`Set waypoint to ${place.name}`}
              style={styles.destination} onPress={() => {
                selectMarker(place);
                if (place.id === PUBLIC_HELIPAD.id || indoor) close();
              }}>
              <Ionicons name={mission?.locked ? 'lock-closed-outline' : mission?.medal ? 'medal-outline' : mission?.completed ? 'checkmark' : place.icon}
                color={mission && !mission.locked ? '#ffd784' : '#b5dfd0'} size={15} />
              <Text style={styles.legendLabel}>{place.name}{mission && !mission.locked && !mission.completed ? ' · ' + mission.reward : ''}</Text>
            </Pressable>;
          })}
        </ScrollView>
        {clear && <MapButton icon="close" label="Clear waypoint" action={clear} />}
      </View>
    </View>
  );
}

function Legend({color, label}: {color: string; label: string}) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, {backgroundColor: color}]} />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mini: {width: 174, height: 84, backgroundColor: '#153943', borderColor: '#dcadd978',
    borderWidth: 1, borderRadius: 12, overflow: 'hidden'},
  streetTile: {position: 'absolute'},
  pressed: {opacity: 0.8},
  compass: {position: 'absolute', left: 6, top: 4, flexDirection: 'row', alignItems: 'center'},
  north: {fontSize: 10, color: '#eff8ee', fontWeight: '900',
    textShadowColor: '#142124', textShadowRadius: 4, textShadowOffset: {width: 0, height: 1}},
  full: {...StyleSheet.absoluteFillObject, backgroundColor: '#112326', paddingHorizontal: 10, paddingVertical: 8, gap: 6},
  heading: {flexDirection: 'row', alignItems: 'center', gap: 11},
  close: {width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#28424a'},
  title: {color: '#eff8ee', fontSize: 24, fontWeight: '800', flex: 1},
  mapBody: {flex: 1, flexDirection: 'row', gap: 7},
  plan: {flex: 1, backgroundColor: '#153943', borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#39585e'},
  zoom: {position: 'absolute', right: 9, top: 9, gap: 5},
  destinations: {flexDirection: 'row', gap: 7, justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap'},
  markerList: {flex: 1},
  markerContent: {gap: 6},
  missionDetail: {flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 9,
    borderRadius: 8, backgroundColor: '#1d3338'},
  missionText: {flex: 1, gap: 2},
  titleSmall: {fontSize: 15, fontWeight: '800', color: '#eff8ee'},
  destination: {flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36, paddingHorizontal: 8,
    borderRadius: 8, backgroundColor: '#28424a'},
  legendItem: {flexDirection: 'row', alignItems: 'center', gap: 5},
  legendDot: {width: 8, height: 8, borderRadius: 4},
  legendLabel: {color: '#dcece2', fontWeight: '600', fontSize: 12},
});
