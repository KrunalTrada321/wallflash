import React, {memo} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import Svg, {Circle, G, Line, Path, Polyline, Rect, Text as MapText} from 'react-native-svg';
import type {GameHud} from './CityScene';
import city from './waterfront.json';

const {west, east, north, south} = city.bounds;
const roadEnd = 75;
const route = city.checkpoints.map(({x, z}) => `${x},${z}`);
const roads = [
  ...city.streetsX.map(x => `M ${x} ${north} V ${south}`),
  ...city.streetsZ.map(z => `M ${west} ${z} H ${roadEnd}`),
].join(' ');
const footprints = (style: string) => city.buildings.filter(building => building.style === style)
  .map(({x, z, width, depth}) => `M ${x - width / 2} ${z - depth / 2} h ${width} v ${depth} h ${-width} Z`).join(' ');
const glassBlocks = footprints('glass');
const masonryBlocks = footprints('deco');

const Streets = memo(function Streets({full}: {full: boolean}) {
  return (
    <>
      <Rect x={west} y={north} width={east - west} height={south - north} fill="#233c3b" />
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
      <Rect x={71} y={north} width={east - 71} height={south - north} fill="#576057" />
      {[east, east + 4, east + 10, east + 18, east + 30].map(x => (
        <Line key={x} x1={x} x2={x} y1={north} y2={south} stroke="#4a838c" strokeOpacity={x === east ? 0.9 : 0.35} />
      ))}
      <Path d={roads} fill="none" stroke="#152b2e" strokeWidth={city.roadWidth + 2} />
      <Path d={roads} fill="none" stroke="#647673" strokeWidth={city.roadWidth} />
      <Path d={roads} fill="none" stroke="#bbaf8b" strokeOpacity={0.55} strokeWidth={0.65} strokeDasharray="2 3" />
      <Path d={glassBlocks} fill="#45646b" stroke="#203637" strokeWidth={0.65} />
      <Path d={masonryBlocks} fill="#52645c" stroke="#203637" strokeWidth={0.65} />
      {full && (
        <>
          {city.districts.map(({name, minX, maxX, minZ, maxZ}) => (
            <MapText key={name} x={(minX + maxX) / 2} y={(minZ + maxZ) / 2 + 2}
              textAnchor="middle" fontSize={7.5} fontWeight="700" fill="#eff4e8"
              stroke="#243c3c" strokeWidth={0.18}>{name}</MapText>
          ))}
          <MapText x={106} y={-8} textAnchor="middle" fontSize={5.5} letterSpacing={1.3} fill="#a3cad0"
            rotation={90} origin="106, -8">WATERFRONT</MapText>
        </>
      )}
    </>
  );
});

function CityPlan({hud, full = false}: {hud: GameHud; full?: boolean}) {
  const goal = hud.mission === 'running' ? city.checkpoints[hud.checkpoint] : undefined;
  const viewBox = full
    ? `${west - 7} ${north - 7} ${city.water.limitX - west + 14} ${south - north + 14}`
    : hud.walking ? `${hud.x - 54} ${hud.z - 40} 108 80` : `${hud.x - 77} ${hud.z - 57} 154 114`;
  return (
    <Svg width="100%" height="100%" viewBox={viewBox} preserveAspectRatio={full ? 'xMidYMid meet' : 'xMidYMid slice'}>
      <Rect x={west - 110} y={north - 100} width={east - west + 220} height={south - north + 200} fill="#153943" />
      <Streets full={full} />
      {goal && (
        <>
          <Polyline points={route.slice(hud.checkpoint).join(' ')} fill="none"
            stroke="#77e8ba" strokeWidth={1.65} strokeDasharray="2.5 2" opacity={0.8} />
          <Circle cx={goal.x} cy={goal.z} r={3.55} fill="#76e5b5" stroke="#16342e" strokeWidth={1} />
        </>
      )}
      {hud.walking && (
        <Circle cx={hud.carX} cy={hud.carZ} r={3.15} fill="#f4947d" stroke="#402c29" strokeWidth={0.95} />
      )}
      <G transform={`translate(${hud.x}, ${hud.z}) rotate(${180 - hud.yaw * 180 / Math.PI})`}>
        <Circle r={5.4} fill="#172c32" opacity={0.9} />
        <Path d="M 0 -4.4 L 3.35 3.35 L 0 2 L -3.35 3.35 Z" fill="#f6fff7" />
      </G>
    </Svg>
  );
}

export function Minimap({hud, open}: {hud: GameHud; open: () => void}) {
  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel="Open full city map"
      style={({pressed}) => [styles.mini, pressed && styles.pressed]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <CityPlan hud={hud} />
      </View>
      <Text style={styles.north}>N</Text>
      <View style={styles.expand}><Ionicons name="expand-outline" color="#e8f8ee" size={14} /></View>
    </Pressable>
  );
}

export function FullCityMap({hud, close}: {hud: GameHud; close: () => void}) {
  return (
    <View style={styles.full} accessibilityViewIsModal>
      <View style={styles.heading}>
        <Pressable onPress={close} style={styles.close} accessibilityRole="button" accessibilityLabel="Close city map">
          <Ionicons name="arrow-back" size={23} color="#eff8ee" />
        </Pressable>
        <Text style={styles.title}>City map</Text>
        <Text style={styles.compass}>▲ N</Text>
      </View>
      <View style={styles.plan}>
        <CityPlan hud={hud} full />
      </View>
      <View style={styles.legend}>
        <Legend color="#f6fff7" label="You" />
        {hud.walking && <Legend color="#f4947d" label="Ferrari" />}
        {hud.mission === 'running' && <Legend color="#76e5b5" label="Delivery route" />}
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
  mini: {width: 112, height: 80, backgroundColor: '#153943', borderColor: '#dcadd978',
    borderWidth: 1, borderRadius: 12, overflow: 'hidden'},
  pressed: {opacity: 0.8},
  north: {position: 'absolute', left: 6, top: 4, fontSize: 10, color: '#eff8ee', fontWeight: '900',
    textShadowColor: '#142124', textShadowRadius: 4, textShadowOffset: {width: 0, height: 1}},
  expand: {position: 'absolute', bottom: 4, right: 4, padding: 4, borderRadius: 5, backgroundColor: '#102629e8'},
  full: {...StyleSheet.absoluteFillObject, backgroundColor: '#112326', paddingHorizontal: 20, paddingVertical: 10, gap: 7},
  heading: {flexDirection: 'row', alignItems: 'center', gap: 11},
  close: {width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#28424a'},
  title: {color: '#eff8ee', fontSize: 24, fontWeight: '800', flex: 1},
  compass: {color: '#b4d4c6', fontSize: 12, fontWeight: '800'},
  plan: {flex: 1, backgroundColor: '#153943', borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#39585e'},
  legend: {flexDirection: 'row', gap: 20, justifyContent: 'center', alignItems: 'center'},
  legendItem: {flexDirection: 'row', alignItems: 'center', gap: 5},
  legendDot: {width: 8, height: 8, borderRadius: 4},
  legendLabel: {color: '#dcece2', fontWeight: '600', fontSize: 12},
});
