# Phase 1 — complete source files

Assumptions: retain the shared vehicle flow; retain the existing scooter ID; all bike meshes and seated riders are explicitly labeled primitive placeholders. Charge measures rechargeable acceleration assist.

Validation: TypeScript and lint passed; 13 Open City tests passed; Android Metro bundle passed. Native launch was not verified because downloading Gradle 8.14 timed out. Phase 2 is pending.

## README.md

````markdown
This is a new [**React Native**](https://reactnative.dev) project, bootstrapped using [`@react-native-community/cli`](https://github.com/react-native-community/cli).

# Getting Started

>**Note**: Make sure you have completed the [React Native - Environment Setup](https://reactnative.dev/docs/environment-setup) instructions till "Creating a new application" step, before proceeding.

## Step 1: Start the Metro Server

First, you will need to start **Metro**, the JavaScript _bundler_ that ships _with_ React Native.

To start Metro, run the following command from the _root_ of your React Native project:

```bash
# using npm
npm start

# OR using Yarn
yarn start
```

## Step 2: Start your Application

Let Metro Bundler run in its _own_ terminal. Open a _new_ terminal from the _root_ of your React Native project. Run the following command to start your _Android_ or _iOS_ app:

### For Android

```bash
# using npm
npm run android

# OR using Yarn
yarn android
```

### For iOS

```bash
# using npm
npm run ios

# OR using Yarn
yarn ios
```

If everything is set up _correctly_, you should see your new app running in your _Android Emulator_ or _iOS Simulator_ shortly provided you have set up your emulator/simulator correctly.

This is one way to run your app — you can also run it directly from within Android Studio and Xcode respectively.

## Step 3: Modifying your App

Now that you have successfully run the app, let's modify it.

1. Open `App.tsx` in your text editor of choice and edit some lines.
2. For **Android**: Press the <kbd>R</kbd> key twice or select **"Reload"** from the **Developer Menu** (<kbd>Ctrl</kbd> + <kbd>M</kbd> (on Window and Linux) or <kbd>Cmd ⌘</kbd> + <kbd>M</kbd> (on macOS)) to see your changes!

   For **iOS**: Hit <kbd>Cmd ⌘</kbd> + <kbd>R</kbd> in your iOS Simulator to reload the app and see your changes!

## Congratulations! :tada:

You've successfully run and modified your React Native App. :partying_face:

### Now what?

- If you want to add this new React Native code to an existing application, check out the [Integration guide](https://reactnative.dev/docs/integration-with-existing-apps).
- If you're curious to learn more about React Native, check out the [Introduction to React Native](https://reactnative.dev/docs/getting-started).

# Troubleshooting

If you can't get this to work, see the [Troubleshooting](https://reactnative.dev/docs/troubleshooting) page.

# Learn More

To learn more about React Native, take a look at the following resources:

- [React Native Website](https://reactnative.dev) - learn more about React Native.
- [Getting Started](https://reactnative.dev/docs/environment-setup) - an **overview** of React Native and how setup your environment.
- [Learn the Basics](https://reactnative.dev/docs/getting-started) - a **guided tour** of the React Native **basics**.
- [Blog](https://reactnative.dev/blog) - read the latest official React Native **Blog** posts.
- [`@facebook/react-native`](https://github.com/facebook/react-native) - the Open Source; GitHub **repository** for React Native.

### Open City — Phase 1 player bikes

The game uses React Native/TypeScript, React Native Filament for 3D rendering,
MMKV for progress, and the existing fixed-step simulation and fleet system.

Open **Pause → Fleet → Bike Garage** to select a superbike, naked bike, scooter,
or cruiser. Purchase at West Depot, then call an owned bike in free roam.
Use the normal vehicle prompt to mount/dismount, left/right to steer, Go to
accelerate, and Brake to stop (hold to reverse). Bikes lean automatically.
The bike instruments show speed, simulated RPM/gear, lean, and rechargeable
acceleration-assist charge; charge recovers while stopped and retains a reserve.
The existing nitro control and chase camera remain available.

All four bike models and their static seated riders are **primitive placeholders**,
explicitly labeled in the garage and HUD. Each type has a distinct silhouette,
color and handling. No downloaded/licensed bike asset is implied.

To add a bike, extend `BikeId` and `BIKES` in `src/Games/OpenCity/bikes.ts`, register
its road vehicle in `campaign.ts`, and add matching body/rider nodes in
`scripts/build_open_city_bikes.py`. Keep the body node named after the vehicle ID
and the rider node named `<id>_rider`; update the `vehicleEntities` mapping in
`CityScene.tsx`. Generate assets using Python with Pillow:
`python3 scripts/build_open_city_bikes.py`. The output is bundled through the
existing Android asset source directory. Purchase ownership and location saves
use the existing registry validation, with no progress-schema reset.

Phase 1 validation: TypeScript, lint, Open City simulation tests, and Android
Metro bundle. Device playtesting is still required. NPC bike traffic, car LOD,
world visuals, and streamed interior templates are separate subsequent phases;
no new car/interior-template API is introduced in Phase 1.

````

## src/Games/OpenCity/bikes.ts

````typescript
/** Phase 1 bikes use labeled primitive placeholder GLBs; speeds are metres/second. */
export type BikeId = 'superbike' | 'naked' | 'scooter' | 'cruiser';
export const BIKES = {
  superbike: {name: 'Vortex Superbike', speed: 52, acceleration: 23, handling: 1.28, weight: 195, color: '#ff536d', price: 900, length: 2.15},
  naked: {name: 'Street Naked', speed: 40, acceleration: 21, handling: 1.48, weight: 180, color: '#51e7c5', price: 650, length: 2.05},
  scooter: {name: 'Marina Scooter', speed: 22, acceleration: 15, handling: 1.65, weight: 115, color: '#ffc46b', price: 450, length: 1.95},
  cruiser: {name: 'Coastal Cruiser', speed: 35, acceleration: 17, handling: 1.12, weight: 285, color: '#9389ff', price: 750, length: 2.45},
};
export const BIKE_IDS = Object.keys(BIKES) as BikeId[];
export function isBike(id: string): id is BikeId {
  'worklet';
  return id === 'superbike' || id === 'naked' || id === 'scooter' || id === 'cruiser';
}
export function bikeTelemetry(id: BikeId, speed: number, steering: number) {
  'worklet';
  const ratio = Math.min(1, Math.abs(speed) / BIKES[id].speed);
  const gear = speed < -0.1 ? 'R' : Math.abs(speed) < 0.2 ? 'N' : String(Math.min(6, Math.floor(ratio * 5) + 1));
  return {gear, rpm: Math.abs(speed) < 0.2 ? 0.12 : 0.3 + (ratio * 5 % 1) * 0.65,
    lean: -steering * Math.min(0.62, Math.abs(speed) * 0.025)};
}

````

## src/Games/OpenCity/BikeHud.tsx

````tsx
import React, {useEffect, useRef} from 'react';
import {Animated, Pressable, StyleSheet, Text, View} from 'react-native';
import {BIKES, BIKE_IDS, bikeTelemetry, type BikeId} from './bikes';

export function BikeHud({id, speed, steering, charge}: {id: BikeId; speed: number; steering: number; charge: number}) {
  const needle = useRef(new Animated.Value(0)).current;
  const telemetry = bikeTelemetry(id, speed, steering);
  useEffect(() => {
    const motion = Animated.timing(needle, {toValue: Math.min(1, Math.abs(speed) / BIKES[id].speed), duration: 180, useNativeDriver: true});
    motion.start();
    return () => motion.stop();
  }, [id, speed, needle]);
  return <View style={[styles.panel, {borderColor: BIKES[id].color}]} accessibilityLabel="Bike instruments">
    <View style={styles.row}><Text style={styles.title}>{BIKES[id].name}</Text><Text style={styles.gear}>{telemetry.gear}</Text></View>
    <View style={styles.row}>
      <View style={styles.dial}><Animated.View style={[styles.needle, {transform: [{rotate: needle.interpolate({inputRange: [0, 1], outputRange: ['-75deg', '75deg']})}]}]} /></View>
      <Text style={styles.speed}>{Math.round(Math.abs(speed) * 3.6)}<Text style={styles.label}> km/h</Text></Text>
    </View>
    <Text style={styles.label}>RPM</Text><View style={styles.track}><View style={[styles.fill, {width: `${telemetry.rpm * 100}%`, backgroundColor: BIKES[id].color}]} /></View>
    <Text style={styles.label}>Assist charge {Math.round(charge * 100)}% · Lean {Math.round(telemetry.lean * 180 / Math.PI)}°</Text>
    <View style={styles.track}><View style={[styles.fill, {width: `${charge * 100}%`}]} /></View>
    <Text style={styles.hint}>Primitive placeholder · Recharge while stopped</Text>
  </View>;
}

export function BikeGarage({owned, cash, canCall, canBuy, buy, call, route}: {
  owned: readonly string[]; cash: number; canCall: boolean; canBuy: boolean; buy: (id: BikeId) => void; call: (id: BikeId) => void; route: () => void;
}) {
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.timing(fade, {toValue: 1, duration: 250, useNativeDriver: true});
    animation.start();
    return () => animation.stop();
  }, [fade]);
  return <Animated.View style={[styles.garage, {opacity: fade}]}><Text style={styles.title}>BIKE GARAGE</Text>{BIKE_IDS.map(id => {
    const bike = BIKES[id]; const purchased = owned.includes(id);
    return <View key={id} style={[styles.panel, {borderColor: bike.color}]}>
      <Text style={styles.title}>{bike.name}</Text>
      <Text style={styles.label}>{Math.round(bike.speed * 3.6)} km/h · {bike.weight} kg</Text>
      <Text style={styles.label}>Acceleration {bike.acceleration} m/s² · Handling {bike.handling.toFixed(2)}</Text>
      <Text style={styles.hint}>Color {bike.color} · Primitive placeholder</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${purchased ? 'Call' : 'Buy'} ${bike.name}`}
        disabled={purchased ? !canCall : canBuy && cash < bike.price}
        onPress={() => purchased ? call(id) : !canBuy ? route() : buy(id)}
        style={({pressed}) => [styles.button, {borderColor: bike.color}, pressed && styles.pressed,
          (purchased ? !canCall : canBuy && cash < bike.price) && styles.disabled]}>
        <Text style={styles.title}>{purchased ? 'Call bike' : !canBuy ? 'Route to West Depot' : `Buy · ${bike.price} coins`}</Text>
      </Pressable>
    </View>;
  })}</Animated.View>;
}
const styles = StyleSheet.create({
  panel: {minWidth: 180, maxWidth: 300, backgroundColor: '#0b1826ed', borderWidth: 1, borderRadius: 14, padding: 10, gap: 5},
  row: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8},
  title: {color: '#ebfaff', fontSize: 12, fontWeight: '900'},
  gear: {color: '#69f7dc', fontSize: 24, fontWeight: '900'},
  speed: {color: '#ffffff', fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums']},
  label: {color: '#bdd9e7', fontSize: 10}, hint: {color: '#9badbf', fontSize: 9},
  dial: {width: 40, height: 30, borderTopWidth: 2, borderColor: '#5cf1da', borderRadius: 20, alignItems: 'center', justifyContent: 'center'},
  needle: {height: 22, width: 2, backgroundColor: '#ffb46c'},
  track: {height: 4, backgroundColor: '#324355', overflow: 'hidden', borderRadius: 2},
  fill: {height: '100%', backgroundColor: '#66e9cd'}, garage: {gap: 10, paddingBottom: 14},
  button: {padding: 10, borderWidth: 1, borderRadius: 10, backgroundColor: '#193244'},
  pressed: {opacity: 0.7}, disabled: {opacity: 0.4},
});

````

## src/Games/OpenCity/campaign.ts

````typescript
import city from './waterfront.json';
import {BIKES, type BikeId} from './bikes';

export type Point = {x: number; z: number};
export type Parking = Point & {yaw: number};
export type VehicleMode = 'road' | 'boat' | 'air';
export type VehicleId = BikeId | 'ferrari' | 'scooter' | 'touring' | 'pickup' | 'apex' | 'boat' | 'helicopter';
export type MissionId = 'handoff' | 'checkpoint' | 'ferry' | 'market' | 'switchback' | 'service' |
  'glass' | 'rough-water' | 'festival' | 'rooftop' | 'lighthouse';

export const WATER_DOCKS = [{x: 88, z: 56, yaw: 0}, {x: 112, z: -142, yaw: 0}];
export const AIR_PADS = [{x: 77, z: 104, yaw: 0}, {x: -307, z: -99, yaw: Math.PI / 2}, {x: 129, z: -145, yaw: 0}];
export const PUBLIC_HELIPAD = {...city.publicHelipad, id: 'training-helipad', name: 'South Wharf Flight Pad', icon: 'airplane-outline'};
export const LANDING_PADS = [...AIR_PADS, PUBLIC_HELIPAD];
export const ISLAND = {west: 113, east: 146, north: -163, south: -129};
export const DEPOT = {x: -72, z: 63};

export const VEHICLES: Record<VehicleId, {name: string; mode: VehicleMode; price: number; speed: number; unlock?: MissionId}> = {
  ferrari: {name: 'Ferrari', mode: 'road', price: 0, speed: 42},
  scooter: {...BIKES.scooter, mode: 'road'},
  superbike: {...BIKES.superbike, mode: 'road'},
  naked: {...BIKES.naked, mode: 'road'},
  cruiser: {...BIKES.cruiser, mode: 'road'},
  touring: {name: 'Touring Coupe', mode: 'road', price: 700, speed: 36, unlock: 'ferry'},
  pickup: {name: 'Service Pickup', mode: 'road', price: 1000, speed: 29, unlock: 'service'},
  apex: {name: 'Apex Supercar', mode: 'road', price: 1850, speed: 48, unlock: 'switchback'},
  boat: {name: 'Harbor Speedboat', mode: 'boat', price: 1500, speed: 24, unlock: 'rough-water'},
  helicopter: {name: 'Harbor Helicopter', mode: 'air', price: 3200, speed: 31, unlock: 'rooftop'},
};
export const VEHICLE_IDS = Object.keys(VEHICLES) as VehicleId[];

export type Objective = Point & {label: string; mode: 'foot' | VehicleMode; kind: 'interact' | 'gate' | 'stop'};
export type Mission = {
  name: string; icon: string; district: string; start: Point; reward: number; seconds: number;
  after?: MissionId; loaner?: VehicleId; launch?: Parking; objectives: readonly Objective[];
};
const foot = (x: number, z: number, label: string): Objective => ({x, z, label, mode: 'foot', kind: 'interact'});
const road = (x: number, z: number, label: string, kind: Objective['kind'] = 'gate'): Objective =>
  ({x, z, label, mode: 'road', kind});

export const CAMPAIGN: Record<MissionId, Mission> = {
  handoff: {name: 'Harbor Handoff', icon: 'cube-outline', district: 'Marina Row', start: city.harbor.dispatch,
    reward: 180, seconds: 0, objectives: []},
  checkpoint: {name: 'Checkpoint Run', icon: 'flag-outline', district: 'Marina Row', start: {x: -39, z: 58},
    reward: 120, seconds: 90, loaner: 'ferrari', launch: {x: -38, z: 55, yaw: Math.PI / 2},
    objectives: city.checkpoints.map(({x, z}, n) => road(x, z, `Checkpoint ${n + 1}`))},
  ferry: {name: 'Last Ferry', icon: 'time-outline', district: 'Harbor Promenade', start: {x: 76, z: 53},
    after: 'handoff', reward: 160, seconds: 100,
    objectives: [foot(75, 40, 'Pick up the ferry manifest'), foot(78, 84, 'Deliver to the pier attendant')]},
  market: {name: 'Market Pickup', icon: 'basket-outline', district: 'West Market', start: {x: -119, z: -52},
    after: 'handoff', reward: 210, seconds: 0, objectives: [
      foot(-109, -46, 'Collect the produce'), foot(-92, -7.5, 'Collect the drinks'),
      foot(-105, 6, 'Drop off the produce'), foot(-76, 6, 'Drop off the drinks')]},
  switchback: {name: 'Switchback Cup', icon: 'trophy-outline', district: 'Hillview', start: {x: -318, z: -167},
    after: 'checkpoint', reward: 260, seconds: 110, loaner: 'touring', launch: {x: -316, z: -165, yaw: Math.PI / 2},
    objectives: [road(-258, -165, 'Reach the hill junction'), road(-256, -110, 'Turn across Hillview'),
      road(-321, -110, 'Cross the west junction'), road(-320, -163, 'Finish the loop')]},
  service: {name: 'Breakwater Service', icon: 'construct-outline', district: 'West Depot', start: DEPOT,
    after: 'ferry', reward: 320, seconds: 0, loaner: 'pickup', launch: {x: -67, z: 55, yaw: 0},
    objectives: [road(-64, 109, 'Stop to load the supplies', 'stop'), road(0, 110, 'Take the south road'),
      road(64, 109, 'Park at Breakwater', 'stop')]},
  glass: {name: 'Glass Quarter Sprint', icon: 'speedometer-outline', district: 'Glass Quarter',
    start: {x: 56.5, z: -49.5}, after: 'switchback', reward: 350, seconds: 75, loaner: 'apex',
    launch: {x: 62, z: -50, yaw: 0}, objectives: [road(64, 0, 'Glass Quarter crossing'),
      road(64, 55, 'Harbor junction'), road(0, 55, 'Marina finish')]},
  'rough-water': {name: 'Rough Water', icon: 'water-outline', district: 'Ferry docks', start: {x: 81, z: 55},
    after: 'service', reward: 440, seconds: 100, loaner: 'boat', launch: WATER_DOCKS[0],
    objectives: [{x: 106, z: -43, label: 'Pass the channel marker', mode: 'boat', kind: 'gate'},
      {...WATER_DOCKS[1], label: 'Stop at the island dock', mode: 'boat', kind: 'stop'}]},
  festival: {name: 'Festival Line', icon: 'musical-notes-outline', district: 'Marina Row', start: {x: -48, z: 66},
    after: 'market', reward: 590, seconds: 85, loaner: 'scooter', launch: {x: -48, z: 57, yaw: Math.PI / 2},
    objectives: [road(-6, 55, 'Collect the lights', 'stop'), road(63, 55, 'Deliver to the promenade', 'stop'),
      road(64, 110, 'Stop at the wharf stage', 'stop')]},
  rooftop: {name: 'Rooftop Relief', icon: 'airplane-outline', district: 'Harbor helipad', start: {x: 77, z: 98},
    after: 'rough-water', reward: 650, seconds: 135, loaner: 'helicopter', launch: AIR_PADS[0],
    objectives: [{x: -48, z: -20, label: 'Fly through the harbor corridor', mode: 'air', kind: 'gate'},
      {...AIR_PADS[1], label: 'Land at the Hillview pad', mode: 'air', kind: 'stop'}]},
  lighthouse: {name: 'Lighthouse After the Storm', icon: 'flashlight-outline', district: 'Harbor helipad',
    start: {x: 77, z: 111}, after: 'rooftop', reward: 700, seconds: 135, loaner: 'helicopter', launch: AIR_PADS[0],
    objectives: [{...AIR_PADS[2], label: 'Land on the island to unload', mode: 'air', kind: 'stop'},
      {...AIR_PADS[0], label: 'Return to the harbor pad', mode: 'air', kind: 'stop'}]},
};
export const MISSION_IDS = Object.keys(CAMPAIGN) as MissionId[];

export function missionUnlocked(id: MissionId, completed: readonly MissionId[]) {
  const after = CAMPAIGN[id].after;
  return !after || completed.includes(after);
}

export function isIsland(x: number, z: number) {
  'worklet';
  return x >= ISLAND.west && x <= ISLAND.east && z >= ISLAND.north && z <= ISLAND.south;
}

````

## src/Games/OpenCity/simulation.ts

````typescript
import city from './waterfront.json';
import {BIKES, isBike} from './bikes';
import type {SavedLocation} from './progress';
import {AIR_PADS, CAMPAIGN, isIsland, LANDING_PADS, VEHICLES, WATER_DOCKS, type MissionId, type Parking, type VehicleId} from './campaign';

export const DELIVERY_SECONDS = 90;
export const SIMULATION_STEP = 1 / 60;
export const NITRO_DURATION = 8;
const NITRO_TICKS = NITRO_DURATION / SIMULATION_STEP;
export const DELIVERY_REWARD = 120;
export const HARBOR_REWARD = 180;
export const BASE_SPEED = 42;
export const MAX_ENGINE_LEVEL = 3;
const HALF_PI = Math.PI / 2;
const HERO_RADIUS = 0.35;
const CAR_RADIUS = 1.2;
const WALK_SPEED = 2.25;
const RUN_SPEED = 6.2;
const COLLISION_CELL = 32;
const collisionGrid: Record<string, typeof city.buildings> = {};
for (const building of city.buildings) {
  const minX = Math.floor((building.x - building.width / 2 - 1.25) / COLLISION_CELL);
  const maxX = Math.floor((building.x + building.width / 2 + 1.25) / COLLISION_CELL);
  const minZ = Math.floor((building.z - building.depth / 2 - 1.25) / COLLISION_CELL);
  const maxZ = Math.floor((building.z + building.depth / 2 + 1.25) / COLLISION_CELL);
  for (let x = minX; x <= maxX; x += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      (collisionGrid[`${x}/${z}`] ??= []).push(building);
    }
  }
}

function nearbyBuildings(x: number, z: number) {
  'worklet';
  return collisionGrid[`${Math.floor(x / COLLISION_CELL)}/${Math.floor(z / COLLISION_CELL)}`];
}

export type MissionStatus = 'ready' | 'running' | 'delivered' | 'expired';
export type HarborStage = 'pickup' | 'drive' | 'handoff' | 'complete';
export type HarborAction = 'pickup' | 'handoff' | 'none';
const harbor = city.harbor;

type PersonalVehicle = Parking & {vehicle: VehicleId};
const roadPickups: Parking[] = [
  {...city.parking, yaw: HALF_PI}, {...city.harbor.bay, yaw: 0},
  {x: 77, z: 55, yaw: 0}, {x: -72, z: 55, yaw: HALF_PI},
  ...city.streetsX.flatMap(x => city.streetsZ.map(z => ({x: x + 2.8, z: z + 11, yaw: 0}))),
];

export function createWorld(harborStage: HarborStage = 'pickup', pickup: PersonalVehicle | null = null) {
  const resumeAtMall = harborStage === 'handoff';
  const heading = resumeAtMall ? 0 : HALF_PI;
  return {
    walking: true,
    heroX: resumeAtMall ? harbor.entrance.x : city.spawn.x,
    heroZ: resumeAtMall ? harbor.entrance.z - 2 : city.spawn.z,
    heroYaw: heading,
    heroPace: 0,
    lift: 0,
    verticalSpeed: 0,
    leapYaw: heading,
    leapSpeed: 0,
    swimming: false,
    swimX: 0,
    swimZ: 0,
    stride: 0,
    gait: 0,
    steps: 0,
    carX: pickup ? pickup.x : resumeAtMall ? harbor.bay.x : city.parking.x,
    carZ: pickup ? pickup.z : resumeAtMall ? harbor.bay.z : city.parking.z,
    carYaw: pickup ? pickup.yaw : heading,
    vehicle: pickup ? pickup.vehicle : 'ferrari' as VehicleId,
    altitude: 0,
    loanerReturn: null as PersonalVehicle | null,
    trafficReturn: null as PersonalVehicle | null,
    trafficSeat: -1,
    roadTopSpeed: 0,
    roadGrip: 1,
    roadLength: pickup && isBike(pickup.vehicle) ? BIKES[pickup.vehicle].length : 4.56,
    speed: 0,
    steering: 0,
    bikeCharge: 1,
    nitro: 1,
    boosting: false,
    boostTicks: 0,
    sprinting: false,
    moveYaw: heading,
    reverseHold: 0,
    exitRequested: false,
    exitBlocked: false,
    walkingYaw: heading,
    attempt: 0,
    mission: 'ready' as MissionStatus,
    missionId: null as MissionId | null,
    checkpoint: 0,
    remaining: DELIVERY_SECONDS,
    harborStage,
  };
}

export type World = ReturnType<typeof createWorld>;

export function restoreLocation(world: World, location: SavedLocation, allowVehicle: boolean) {
  'worklet';
  if (!location.walking && allowVehicle && (VEHICLES[location.vehicle].mode !== 'air' || location.altitude <= 62)) {
    if (VEHICLES[location.vehicle].mode === 'road' && !carFits(location.x, location.z, location.yaw, [], null, isBike(location.vehicle) ? BIKES[location.vehicle].length : 4.56)) return false;
    world.vehicle = location.vehicle;
    world.roadLength = isBike(location.vehicle) ? BIKES[location.vehicle].length : location.vehicle === 'pickup' ? 4.72 : 4.56;
    world.carX = location.x; world.carZ = location.z; world.carYaw = location.yaw;
    world.altitude = VEHICLES[location.vehicle].mode === 'air' ? location.altitude : 0;
    world.walking = false;
    world.speed = 0;
    return true;
  }
  if (!location.walking || !freeSpace(location.x, location.z, HERO_RADIUS, true)) return false;
  if (!pointClearOfVehicles(location.x, location.z, location.x, location.z, [],
    {x: world.carX, z: world.carZ, yaw: world.carYaw, length: world.roadLength})) return false;
  world.heroX = location.x; world.heroZ = location.z;
  world.heroYaw = location.yaw; world.walkingYaw = location.yaw; world.moveYaw = location.yaw;
  world.walking = true;
  world.swimming = location.x > city.bounds.east && !isIsland(location.x, location.z);
  world.lift = world.swimming ? 0.42 : 0;
  return true;
}

export function isInsideGalleria(x: number, z: number) {
  'worklet';
  const {west, east, north, south} = harbor.mall;
  return x > west && x < east && z > north && z < south;
}

export function galleriaHeight(x: number, z: number) {
  'worklet';
  if (!isInsideGalleria(x, z)) return 0;
  const ramp = harbor.ramp;
  if (z >= ramp.south) return ramp.rise;
  if (x >= ramp.west && x <= ramp.east && z > ramp.north) {
    return ramp.rise * (z - ramp.north) / (ramp.south - ramp.north);
  }
  return 0;
}

export function galleriaActivity(world: World) {
  'worklet';
  if (!world.walking || world.swimming || world.lift > 0.4 || !isInsideGalleria(world.heroX, world.heroZ) ||
    galleriaHeight(world.heroX, world.heroZ) > 0.6) return '';
  for (const venue of harbor.activities) {
    if (Math.hypot(world.heroX - venue.x, world.heroZ - venue.z) < 2.0) return venue.id;
  }
  return '';
}

export function harborAction(world: World): HarborAction {
  'worklet';
  if (!world.walking || world.swimming || world.lift > 0.3) return 'none';
  const pickup = world.harborStage === 'pickup';
  if (pickup && world.missionId !== 'handoff') return 'none';
  if (world.harborStage === 'complete') return 'none';
  if (!pickup && world.harborStage !== 'handoff') return 'none';
  const point = pickup ? harbor.dispatch : harbor.counter;
  if (!pickup && galleriaHeight(world.heroX, world.heroZ) > 0.5) return 'none';
  return Math.hypot(world.heroX - point.x, world.heroZ - point.z) <= 2.6 ? pickup ? 'pickup' : 'handoff' : 'none';
}

export function interactHarbor(world: World) {
  'worklet';
  const action = harborAction(world);
  if (action === 'pickup') world.harborStage = 'drive';
  else if (action === 'handoff') {
    world.harborStage = 'complete';
    if (world.missionId === 'handoff') world.mission = 'delivered';
  }
}

export function freeSpace(x: number, z: number, radius: number, allowWater = false) {
  'worklet';
  const {west, east, north, south} = city.bounds;
  if (x - radius < west + 1 || x + radius > (allowWater ? city.water.limitX : east)
    || z - radius < north + 1 || z + radius > south - 1) {
    return false;
  }
  const buildings = nearbyBuildings(x, z);
  for (const building of buildings || []) {
    if (
      Math.abs(x - building.x) < building.width / 2 + radius &&
      Math.abs(z - building.z) < building.depth / 2 + radius
    ) {
      return false;
    }
  }
  if (Math.hypot(x - 28, z - 29) < 3.75 + radius) {
    return false;
  }
  if (z > 61 && z < 67 && x > -49 && x < -41 || z > -51 && z < -24 && x > 7 && x < 56) {
    for (const barrier of harbor.barriers) {
      if (Math.abs(x - barrier.x) < barrier.width / 2 + radius &&
        Math.abs(z - barrier.z) < barrier.depth / 2 + radius) return false;
    }
  }
  return true;
}

export function groundHeight(x: number, z: number) {
  'worklet';
  if (isIsland(x, z)) return 0.18;
  if (x > city.bounds.east) return city.water.surface - 1.0;
  if (isInsideGalleria(x, z)) return 0.18 + galleriaHeight(x, z);
  for (const district of city.districts) {
    if (x >= district.minX && x <= district.maxX && z >= district.minZ && z <= district.maxZ) {
      return 0.18;
    }
  }
  return x > 71 ? 0.18 : 0;
}

export type TrafficPosition = {x: number; z: number; yaw?: number; length?: number; state?: 'moving' | 'parked' | 'claimed'};
type PersonPosition = {x: number; z: number; health: number};

export type TrafficCar = TrafficPosition & {
  yaw: number;
  speed: number;
  vehicle: VehicleId;
  name: string;
  state: 'moving' | 'parked' | 'claimed';
  topSpeed?: number;
  grip?: number;
  length?: number;
};

function carFits(x: number, z: number, yaw: number, traffic: readonly TrafficPosition[], parked?: TrafficPosition | null, length = 4.56, people: readonly PersonPosition[] = []) {
  'worklet';
  const radius = length < 3 ? 0.48 : CAR_RADIUS;
  const endOffset = length / 2 - radius;
  const dx = Math.sin(yaw) * endOffset;
  const dz = Math.cos(yaw) * endOffset;
  if (isInsideGalleria(x, z) || isInsideGalleria(x + dx, z + dz) || isInsideGalleria(x - dx, z - dz)) return false;
  if (!freeSpace(x + dx, z + dz, radius) || !freeSpace(x - dx, z - dz, radius)) return false;
  const limit = 2.2 * 2.2;
  for (let index = -1; index < traffic.length; index += 1) {
    const car = index < 0 ? parked : traffic[index];
    if (!car) continue;
    if (car.state === 'claimed') continue;
    const xx = x - car.x;
    const zz = z - car.z;
    if (Math.abs(xx) > 2.2 + endOffset || Math.abs(zz) > 2.2 + endOffset) continue;
    if ((xx + dx) ** 2 + (zz + dz) ** 2 < limit || (xx - dx) ** 2 + (zz - dz) ** 2 < limit) {
      return false;
    }
  }
  for (const person of people) {
    if (person.health <= 0 || Math.abs(person.x - x) > length + 2 || Math.abs(person.z - z) > length + 2) continue;
    const px = person.x - x; const pz = person.z - z;
    const along = Math.sin(yaw) * px + Math.cos(yaw) * pz;
    const side = Math.cos(yaw) * px - Math.sin(yaw) * pz;
    if (Math.abs(along) < length / 2 + 0.35 && Math.abs(side) < radius + 0.35) return false;
  }
  return true;
}

export function pointClearOfVehicles(x: number, z: number, oldX: number, oldZ: number,
  traffic: readonly TrafficPosition[], personal: TrafficPosition | null) {
  'worklet';
  for (let i = -1; i < traffic.length; i += 1) {
    const car = i < 0 ? personal : traffic[i];
    if (!car || car.state === 'claimed') continue;
    const dx = x - car.x; const dz = z - car.z;
    const halfLength = (car.length ?? 4.56) / 2 + 0.35;
    if (Math.abs(dx) > halfLength + 1.5 || Math.abs(dz) > halfLength + 1.5) continue;
    const yaw = car.yaw ?? 0;
    const sin = Math.sin(yaw); const cos = Math.cos(yaw);
    const along = Math.abs(sin * dx + cos * dz) / halfLength;
    const side = Math.abs(cos * dx - sin * dz) / 1.31;
    if (along < 1 && side < 1) {
      const ox = oldX - car.x; const oz = oldZ - car.z;
      const before = Math.max(Math.abs(sin * ox + cos * oz) / halfLength, Math.abs(cos * ox - sin * oz) / 1.31);
      // Permit someone already intersecting a car to move out of it.
      if (before >= 1 || Math.max(along, side) <= before) return false;
    }
  }
  return true;
}

function heroFits(world: World, x: number, z: number, traffic: readonly TrafficPosition[] = []) {
  'worklet';
  if (!isIsland(x, z) && !isIsland(world.heroX, world.heroZ) &&
    (x > city.bounds.east) !== world.swimming && world.lift < 0.9) {
    let nearLadder = false;
    for (const access of city.water.accessZ) {
      if (Math.abs(z - access) < 4.5) nearLadder = true;
    }
    if (!nearLadder) return false;
  }
  if (world.lift > 2) return cameraClearance(x, groundHeight(x, z) + world.lift, z);
  const dx = x - world.carX;
  const dz = z - world.carZ;
  const along = Math.sin(world.carYaw) * dx + Math.cos(world.carYaw) * dz;
  const side = Math.cos(world.carYaw) * dx - Math.sin(world.carYaw) * dz;
  const bodyClear = Math.abs(along) >= (isBike(world.vehicle) ? BIKES[world.vehicle].length / 2 : 2.18) + HERO_RADIUS || Math.abs(side) >= (isBike(world.vehicle) ? 0.38 : 0.96) + HERO_RADIUS;
  return bodyClear && pointClearOfVehicles(x, z, world.heroX, world.heroZ, traffic, null) && freeSpace(x, z, HERO_RADIUS, true);
}

export function canEnter(world: World) {
  'worklet';
  const dx = world.heroX - world.carX;
  const dz = world.heroZ - world.carZ;
  const along = Math.sin(world.carYaw) * dx + Math.cos(world.carYaw) * dz;
  const side = Math.cos(world.carYaw) * dx - Math.sin(world.carYaw) * dz;
  const mode = VEHICLES[world.vehicle].mode;
  if (mode === 'boat') return Math.hypot(dx, dz) < 5.8;
  if (mode === 'air') return world.altitude < 0.55 && !world.swimming && Math.hypot(dx, dz) < 3.8;
  return !world.swimming && world.lift < 0.3 && Math.abs(along) < 1.7 && Math.abs(side) > 0.8 && Math.abs(side) < 2.8;
}

export function vehicleAtDoor(world: World, traffic: readonly TrafficCar[]) {
  'worklet';
  if (!world.walking || world.swimming || world.lift > 0.3 || isInsideGalleria(world.heroX, world.heroZ)) return -1;
  let door = canEnter(world) ? -2 : -1;
  let nearest = door === -2 ? Math.hypot(world.heroX - world.carX, world.heroZ - world.carZ) : Infinity;
  const personal = world.trafficReturn;
  for (let index = -3; index < traffic.length; index += 1) {
    if (index === -2 || index === -1) continue;
    const car = index === -3 ? personal : traffic[index];
    if (!car) continue;
    if (index >= 0 && (world.mission === 'running' || traffic[index].state === 'claimed' || traffic[index].speed > 2.3)) continue;
    const dx = world.heroX - car.x;
    const dz = world.heroZ - car.z;
    const distance = Math.hypot(dx, dz);
    if (distance >= nearest || distance > 3.1) continue;
    const mode = VEHICLES[car.vehicle].mode;
    const along = Math.sin(car.yaw) * dx + Math.cos(car.yaw) * dz;
    const side = Math.cos(car.yaw) * dx - Math.sin(car.yaw) * dz;
    if (mode === 'road' && (Math.abs(along) >= 2.15 || Math.abs(side) < 0.85 || Math.abs(side) >= 2.8)) continue;
    nearest = distance;
    door = index;
  }
  return door;
}

function exitVehicle(world: World) {
  'worklet';
  world.exitRequested = false;
  const mode = VEHICLES[world.vehicle].mode;
  if (mode === 'air' && world.altitude > 0.55) {
    world.exitBlocked = true;
    return;
  }
  if (mode === 'boat') {
    for (const dock of WATER_DOCKS) {
      if (Math.hypot(world.carX - dock.x, world.carZ - dock.z) < 7) {
        world.heroX = dock.x < 100 ? 82.4 : 114.8;
        world.heroZ = dock.z;
        world.walking = true;
        world.swimming = false;
        world.speed = 0;
        world.lift = 0;
        return;
      }
    }
    world.exitBlocked = true;
    return;
  }
  const candidates = [Math.PI / 2, -Math.PI / 2, Math.PI, 0, Math.PI / 4, -Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4];
  for (const angle of candidates) {
    const distance = Math.abs(Math.cos(angle)) > 0.5 ? 2.65 : 1.75;
    const exitX = world.carX + Math.sin(world.carYaw + angle) * distance;
    const exitZ = world.carZ + Math.cos(world.carYaw + angle) * distance;
    if ((exitX < city.bounds.east || isIsland(exitX, exitZ)) && heroFits(world, exitX, exitZ)) {
      world.heroX = exitX;
      world.heroZ = exitZ;
      world.heroYaw = world.carYaw;
      world.walkingYaw = world.carYaw;
      world.walking = true;
      world.sprinting = false;
      world.moveYaw = world.carYaw;
      world.boosting = false;
      world.boostTicks = 0;
      world.stride = 0;
      world.heroPace = 0;
      world.lift = 0;
      world.verticalSpeed = 0;
      world.speed = 0;
      world.steering = 0;
      world.reverseHold = 0;
      return;
    }
  }
  world.exitBlocked = true;
}

export function toggleVehicle(world: World) {
  'worklet';
  world.exitBlocked = false;
  if (world.walking) {
    if (canEnter(world)) {
      world.walking = false;
      world.sprinting = false;
      world.heroPace = 0;
      world.stride = 0;
    }
    return;
  }
  if (VEHICLES[world.vehicle].mode === 'air' && world.altitude > 0.55) {
    world.exitBlocked = true;
    return;
  }
  world.exitRequested = !world.exitRequested;
  if (world.exitRequested && Math.abs(world.speed) < 0.2) {
    exitVehicle(world);
  }
}

export function startDelivery(world: World, attempt: number) {
  'worklet';
  startCampaign(world, 'checkpoint', attempt, 0, DELIVERY_SECONDS);
}

function parkVehicle(world: World, vehicle: VehicleId, place: Parking) {
  'worklet';
  world.vehicle = vehicle;
  world.carX = place.x;
  world.carZ = place.z;
  world.carYaw = place.yaw;
  world.altitude = 0;
  world.speed = 0;
  world.steering = 0;
  world.exitRequested = false;
  world.exitBlocked = false;
  world.nitro = 1;
  world.boosting = false;
  world.boostTicks = 0;
  world.roadTopSpeed = 0;
  world.roadGrip = 1;
  world.roadLength = isBike(vehicle) ? BIKES[vehicle].length : vehicle === 'pickup' ? 4.72 : 4.56;
}

export function restorePersonalVehicle(world: World, traffic: TrafficCar[]) {
  'worklet';
  const personal = world.trafficReturn;
  const car = traffic[world.trafficSeat];
  if (!personal || !car) return;
  car.x = world.carX;
  car.z = world.carZ;
  car.yaw = world.carYaw;
  car.speed = 0;
  car.state = 'parked';
  world.trafficSeat = -1;
  world.trafficReturn = null;
  parkVehicle(world, personal.vehicle, personal);
}

export function interactWithVehicle(world: World, traffic: TrafficCar[]) {
  'worklet';
  if (!world.walking) {
    toggleVehicle(world);
    return;
  }
  const door = vehicleAtDoor(world, traffic);
  if (door === -1) return;
  if (door === -2) {
    toggleVehicle(world);
    return;
  }
  restorePersonalVehicle(world, traffic);
  if (door >= 0) {
    const car = traffic[door];
    world.trafficReturn = {vehicle: world.vehicle, x: world.carX, z: world.carZ, yaw: world.carYaw};
    parkVehicle(world, car.vehicle, car);
    world.roadTopSpeed = car.topSpeed ?? 0;
    world.roadGrip = car.grip ?? 1;
    world.roadLength = car.length ?? world.roadLength;
    world.trafficSeat = door;
    car.state = 'claimed';
  }
  world.walking = false;
  world.sprinting = false;
  world.heroPace = 0;
  world.stride = 0;
}

export function missionCanStart(world: World, id: MissionId) {
  'worklet';
  const spot = CAMPAIGN[id].start;
  const x = world.walking ? world.heroX : world.carX;
  const z = world.walking ? world.heroZ : world.carZ;
  return world.mission !== 'running' && !world.swimming && world.altitude < 0.55 && world.lift < 0.3 &&
    (world.walking || Boolean(CAMPAIGN[id].loaner)) &&
    Math.abs(world.speed) < 1.4 && Math.hypot(spot.x - x, spot.z - z) < (world.walking ? 4 : 5);
}

export function endCampaign(world: World, savedHarborStage?: HarborStage) {
  'worklet';
  const currentId = world.missionId;
  const personal = world.loanerReturn;
  if (personal) {
    if (!world.walking) {
      const safe = currentId ? CAMPAIGN[currentId].start : city.spawn;
      world.heroX = safe.x;
      world.heroZ = safe.z;
      world.walking = true;
      world.swimming = false;
      world.lift = 0;
      world.verticalSpeed = 0;
    }
    parkVehicle(world, personal.vehicle, personal);
    world.loanerReturn = null;
  }
  if (currentId === 'handoff') world.harborStage = savedHarborStage ?? world.harborStage;
  world.mission = 'ready';
  world.missionId = null;
}

export function startCampaign(world: World, id: MissionId, attempt: number, checkpoint: number, remaining: number, resume = false) {
  'worklet';
  const mission = CAMPAIGN[id];
  world.attempt = attempt;
  world.missionId = id;
  world.mission = 'running';
  world.checkpoint = checkpoint;
  world.remaining = remaining;
  world.stride = 0;
  world.heroPace = 0;
  world.lift = 0;
  world.verticalSpeed = 0;
  world.swimming = false;
  world.sprinting = false;
  world.reverseHold = 0;
  if (id === 'handoff') {
    if (!resume) world.harborStage = 'pickup';
    world.walking = true;
  } else if (mission.loaner && mission.launch) {
    const recall = world.loanerReturn;
    if (!resume && !world.walking && VEHICLES[world.vehicle].mode === VEHICLES[mission.loaner].mode) return;
    world.loanerReturn = recall || {vehicle: world.vehicle, x: world.carX, z: world.carZ, yaw: world.carYaw};
    parkVehicle(world, mission.loaner, mission.launch);
    world.walking = false;
    if (checkpoint > 0) {
      const spot = mission.objectives[checkpoint - 1];
      const next = mission.objectives[checkpoint];
      world.carX = spot.x;
      world.carZ = spot.z;
      world.carYaw = Math.atan2(next.x - spot.x, next.z - spot.z);
      if (VEHICLES[world.vehicle].mode === 'air') world.altitude = 14;
    }
  } else if (resume) {
    const spot = checkpoint > 0 ? mission.objectives[checkpoint - 1] : mission.start;
    world.heroX = spot.x;
    world.heroZ = spot.z;
    world.walking = true;
  }
}

export function cameraClearance(x: number, y: number, z: number) {
  'worklet';
  const buildings = nearbyBuildings(x, z);
  for (const building of buildings || []) {
    if (
      y < building.height + 0.6 &&
      Math.abs(x - building.x) < building.width / 2 + 0.6 &&
      Math.abs(z - building.z) < building.depth / 2 + 0.6
    ) {
      return false;
    }
  }
  if (x > 7 && x < 56 && z > -50 && z < -24) {
    for (const barrier of harbor.barriers) {
      if (y < barrier.height + 0.25 && Math.abs(x - barrier.x) < barrier.width / 2 + 0.22 &&
        Math.abs(z - barrier.z) < barrier.depth / 2 + 0.22) return false;
    }
  }
  return true;
}

export function dispatchVehicle(world: World, vehicle: VehicleId, traffic: TrafficCar[], preferredPad = -1) {
  'worklet';
  if (!world.walking || world.mission === 'running') return false;
  const mode = VEHICLES[vehicle].mode;
  const candidates = mode === 'air' ? AIR_PADS : mode === 'boat' ? WATER_DOCKS : roadPickups;
  const parkedTraffic = world.trafficSeat >= 0 ? {x: world.carX, z: world.carZ} : null;
  let best: Parking | undefined;
  let nearest = Infinity;
  for (let index = 0; index < candidates.length; index += 1) {
    const spot = candidates[index];
    if (preferredPad >= 0 && mode === 'air' && index !== preferredPad) continue;
    const range = Math.hypot(world.heroX - spot.x, world.heroZ - spot.z);
    if (range >= nearest ||
      mode === 'road' && (range < 5.5 || !carFits(spot.x, spot.z, spot.yaw, traffic, parkedTraffic)) ||
      mode === 'air' && (range < 2.7 || !cameraClearance(spot.x, groundHeight(spot.x, spot.z) + 1.2, spot.z))) continue;
    nearest = range;
    best = spot;
  }
  if (!best) return false;
  restorePersonalVehicle(world, traffic);
  parkVehicle(world, vehicle, best);
  return true;
}

export function canAdvanceJob(world: World) {
  'worklet';
  if (world.mission !== 'running' || !world.missionId || world.missionId === 'handoff') return false;
  const target = CAMPAIGN[world.missionId].objectives[world.checkpoint];
  if (!target) return false;
  const mode = world.walking ? 'foot' : VEHICLES[world.vehicle].mode;
  const x = world.walking ? world.heroX : world.carX;
  const z = world.walking ? world.heroZ : world.carZ;
  if (mode !== target.mode || Math.hypot(x - target.x, z - target.z) > (mode === 'foot' ? 2.8 : mode === 'air' ? 10 : 5.2)) return false;
  if (target.kind === 'stop') return Math.abs(world.speed) < 1.35 && world.altitude < 0.55;
  return mode !== 'air' || world.altitude > 5;
}

export function advanceJob(world: World) {
  'worklet';
  if (!world.missionId || !canAdvanceJob(world)) return;
  world.checkpoint += 1;
  if (world.checkpoint >= CAMPAIGN[world.missionId].objectives.length) world.mission = 'delivered';
}

function approach(from: number, to: number, amount: number) {
  'worklet';
  return from < to ? Math.min(to, from + amount) : Math.max(to, from - amount);
}

export function startNitro(world: World) {
  'worklet';
  if (world.walking || world.exitRequested || world.boostTicks > 0 || world.nitro < 1 || VEHICLES[world.vehicle].mode !== 'road') return false;
  world.boostTicks = NITRO_TICKS;
  return true;
}

function drive(world: World, steer: number, gas: number, brake: number, level: number, dt: number, traffic: readonly TrafficPosition[], people: readonly PersonPosition[]) {
  'worklet';
  const bike = isBike(world.vehicle) ? BIKES[world.vehicle] : null;
  if (bike) world.bikeCharge = Math.max(0.15, Math.min(1, world.bikeCharge + (Math.abs(world.speed) < 0.3 ? dt / 40 : -dt / 600)));
  world.boosting = world.boostTicks > 0 && brake < 0.05 && !world.exitRequested;
  if (world.boostTicks > 0) {
    world.boostTicks -= 1;
    world.nitro = world.boostTicks / NITRO_TICKS;
  } else {
    world.nitro = Math.min(1, world.nitro + dt / 7);
  }
  let speed = world.speed;

  if (world.exitRequested) {
    speed = approach(speed, 0, 45 * dt);
  } else if (brake > 0.05) {
    if (speed > 0.15) {
      speed = approach(speed, 0, 32 * brake * dt);
      world.reverseHold = 0;
    } else {
      world.reverseHold += dt;
      if (world.reverseHold > 0.26) {
        speed = Math.max(-8, speed - 8 * brake * dt);
      }
    }
  } else {
    world.reverseHold = 0;
    const topSpeed = world.roadTopSpeed || VEHICLES[world.vehicle].speed;
    const maxSpeed = topSpeed + (world.vehicle === 'ferrari' && world.trafficSeat < 0 ? level * 3 : 0) +
      (world.boosting ? bike ? 7 : 23 : 0);
    const throttle = world.boosting ? 1 : gas;
    const target = maxSpeed * throttle;
    const acceleration = speed > target ? 6 : bike ? bike.acceleration * (195 / bike.weight) ** 0.2 * (0.6 + world.bikeCharge * 0.4) : world.boosting ? 25 : 12 + level * 1.3;
    speed = approach(speed, target, acceleration * dt);
  }

  world.steering += ((world.exitRequested ? 0 : steer) - world.steering) * (1 - Math.exp(-16 * dt));
  const grip = Math.min(1, Math.abs(speed) / 2.2);
  const turnRate = (bike ? 2.0 * bike.handling : 2.0 * world.roadGrip) / (1 + Math.abs(speed) * (bike ? 0.047 : 0.055));
  const yaw = world.carYaw - world.steering * Math.sign(speed) * grip * turnRate * dt;
  const nextX = world.carX + Math.sin(yaw) * speed * dt;
  const nextZ = world.carZ + Math.cos(yaw) * speed * dt;
  const backup = world.trafficReturn;
  const parked = backup && VEHICLES[backup.vehicle].mode === 'road' ? backup : null;
  if (carFits(nextX, nextZ, yaw, traffic, parked, world.roadLength, people)) {
    world.carX = nextX;
    world.carZ = nextZ;
    world.carYaw = yaw;
  } else {
    speed = 0;
    // Allow the wheels to turn the car away from an obstacle if the new footprint is clear.
    if (carFits(world.carX, world.carZ, yaw, traffic, parked, world.roadLength, people)) {
      world.carYaw = yaw;
    }
  }
  world.speed = speed;
  if (world.exitRequested && Math.abs(speed) < 0.2) {
    exitVehicle(world);
  }
}

export function jump(world: World, forwardYaw = world.heroYaw) {
  'worklet';
  if (!world.walking || world.swimming || world.lift > 0 || world.verticalSpeed !== 0) return false;
  world.verticalSpeed = 5.1;
  world.leapYaw = world.heroPace > 1 ? world.moveYaw : forwardYaw;
  world.leapSpeed = Math.max(2.8, Math.min(5.75, world.heroPace));
  return true;
}

function driveSpecialVehicle(world: World, steer: number, gas: number, brake: number, climb: boolean, descend: boolean, dt: number) {
  'worklet';
  const vehicle = VEHICLES[world.vehicle];
  const airborne = vehicle.mode === 'air';
  const yaw = world.carYaw - steer * (airborne ? 1.6 : 1.3) * dt;
  const target = world.exitRequested ? 0 : (gas - brake * 0.35) * vehicle.speed;
  let speed = approach(world.speed, target, (airborne ? 13 : 9) * dt);
  const x = world.carX + Math.sin(yaw) * speed * dt;
  const z = world.carZ + Math.cos(yaw) * speed * dt;
  const {west, east, north, south} = city.bounds;
  if (airborne) {
    let onPad = false;
    for (const pad of LANDING_PADS) {
      if (Math.hypot(world.carX - pad.x, world.carZ - pad.z) < 6.5) onPad = true;
    }
    const lift = (Number(climb) - Number(descend || world.exitRequested)) * 7.2 * dt;
    const clearance = onPad ? 0 : 5.5;
    if (lift > 0) world.altitude = Math.min(62, world.altitude + lift);
    if (lift < 0) world.altitude = Math.max(Math.min(world.altitude, clearance), world.altitude + lift);
    if (world.altitude > 1.65 && x > west + 3 && x < city.water.limitX - 2 && z > north + 3 && z < south - 3 &&
      cameraClearance(x, world.altitude + 0.4, z)) {
      world.carX = x;
      world.carZ = z;
    } else {
      speed = 0;
    }
  } else if (x > east + 1.3 && x < city.water.limitX - 1.2 && z > north + 2 && z < south - 2 && !isIsland(x, z)) {
    world.carX = x;
    world.carZ = z;
  } else {
    speed = 0;
  }
  world.carYaw = yaw;
  world.speed = speed;
  if (world.exitRequested && Math.abs(speed) < 0.2 && world.altitude < 0.55) exitVehicle(world);
}

export function stepWorld(
  world: World,
  steer: number,
  forward: number,
  throttle: number,
  brake: number,
  orbit: number,
  engineLevel: number,
  autoRun = false,
  carSteer = 0,
  climb = false,
  traffic: readonly TrafficPosition[] = [],
  descend = false,
  people: readonly PersonPosition[] = [],
) {
  'worklet';
  const dt = SIMULATION_STEP;
  if (world.walking) {
    const yaw = world.walkingYaw + orbit;
    const input = Math.min(1, Math.hypot(steer, forward));
    const autoForward = autoRun && input < 0.12 && !world.swimming;
    world.sprinting = !world.swimming && (autoRun || input >= (world.sprinting ? 0.81 : 0.94));
    let dx = autoForward ? Math.sin(yaw) : Math.sin(yaw) * forward - Math.cos(yaw) * steer;
    let dz = autoForward ? Math.cos(yaw) : Math.cos(yaw) * forward + Math.sin(yaw) * steer;
    if (world.swimming) {
      const drag = 1 - Math.exp(-4.4 * dt);
      world.swimX += (dx - world.swimX) * drag;
      world.swimZ += (dz - world.swimZ) * drag;
      dx = world.swimX;
      dz = world.swimZ;
    }
    const flying = !world.swimming && climb && (world.lift > 0 || world.verticalSpeed > 0);
    const leaping = !flying && !world.swimming && world.leapSpeed > 0 && (world.lift > 0 || world.verticalSpeed !== 0);
    if (leaping) {
      if (input > 0.18) {
        const turn = Math.atan2(dx, dz) - world.leapYaw;
        world.leapYaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * dt * 1.3;
      }
      dx = Math.sin(world.leapYaw);
      dz = Math.cos(world.leapYaw);
    }
    const strength = Math.min(1, Math.hypot(dx, dz));
    const sprintSpeed = RUN_SPEED * (autoRun ? 1 : 0.80 + strength * 0.20);
    const targetSpeed = leaping ? world.leapSpeed : strength > 0.06 ? world.swimming ? 2.55 * strength :
      world.sprinting ? sprintSpeed : WALK_SPEED * strength : 0;
    const wasMoving = world.stride > 0.10;
    world.stride = targetSpeed ? approach(world.stride, targetSpeed, (world.stride > targetSpeed ? 15 : 10.5) * dt) : 0;
    world.heroPace = 0;
    if (targetSpeed) {
      const previousX = world.heroX;
      const previousZ = world.heroZ;
      const requestedYaw = Math.atan2(dx, dz);
      const deltaYaw = requestedYaw - world.moveYaw;
      const turn = Math.atan2(Math.sin(deltaYaw), Math.cos(deltaYaw));
      world.moveYaw = !leaping && world.sprinting && wasMoving ? world.moveYaw + turn * (1 - Math.exp(-14 * dt)) : requestedYaw;
      const move = dt * (leaping ? world.leapSpeed : world.stride);
      const x = world.heroX + Math.sin(world.moveYaw) * move;
      const z = world.heroZ + Math.cos(world.moveYaw) * move;
      if (heroFits(world, x, world.heroZ, traffic)) world.heroX = x;
      if (heroFits(world, world.heroX, z, traffic)) world.heroZ = z;
      const movedX = world.heroX - previousX;
      const movedZ = world.heroZ - previousZ;
      const distance = Math.hypot(movedX, movedZ);
      world.heroPace = distance / dt;
      if (distance > 0 && !world.swimming && !leaping) {
        const runMix = Math.max(0, Math.min(1, (world.heroPace - 2.1) / 3.7));
        const phase = world.gait + distance / (0.88 + 0.94 * runMix);
        world.steps += Math.floor(phase) - Math.floor(world.gait);
        world.gait = phase % 2;
      }
      const targetYaw = distance > 0.0001 ? Math.atan2(movedX, movedZ) : world.moveYaw;
      const difference = targetYaw - world.heroYaw;
      world.heroYaw += Math.atan2(Math.sin(difference), Math.cos(difference)) * (1 - Math.exp(-15 * dt));
    }
    const inWater = world.heroX > city.bounds.east && !isIsland(world.heroX, world.heroZ);
    if (inWater !== world.swimming) {
      world.swimming = inWater;
      world.leapSpeed = 0;
      world.lift = inWater ? 0.42 : 0;
      world.verticalSpeed = inWater ? Math.min(0.5, world.verticalSpeed) : 0;
      world.swimX = inWater ? dx * 0.65 : 0;
      world.swimZ = inWater ? dz * 0.65 : 0;
    }
    if (world.swimming) {
      world.verticalSpeed += (-world.lift * 17 - world.verticalSpeed * 5) * dt;
      world.lift += world.verticalSpeed * dt;
    } else if (world.lift > 0 || world.verticalSpeed !== 0) {
      world.verticalSpeed = flying && world.lift < 45 ? approach(world.verticalSpeed, 5, 18 * dt) : world.verticalSpeed - 10.8 * dt;
      world.lift = Math.max(0, world.lift + world.verticalSpeed * dt);
      if (world.lift === 0) {
        world.verticalSpeed = 0;
        world.leapSpeed = 0;
      }
    }
  } else {
    if (VEHICLES[world.vehicle].mode === 'road') drive(world, carSteer, throttle, brake, engineLevel, dt, traffic, people);
    else driveSpecialVehicle(world, carSteer, throttle, brake, climb, descend, dt);
  }

  if (world.harborStage === 'drive' && Math.abs(world.speed) < 1.8 &&
    Math.hypot(world.carX - harbor.bay.x, world.carZ - harbor.bay.z) < 3.25) {
    world.harborStage = 'handoff';
  }

  if (world.mission === 'running' && world.missionId && world.missionId !== 'handoff') {
    const job = CAMPAIGN[world.missionId];
    if (job.seconds > 0) {
      world.remaining = Math.max(0, world.remaining - dt);
      if (world.remaining === 0) {
        world.mission = 'expired';
        return;
      }
    }
    const objective = job.objectives[world.checkpoint];
    if (objective && objective.kind !== 'interact') advanceJob(world);
  }
}

````

## src/Games/OpenCity/CityScene.tsx

````tsx
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {StyleSheet} from 'react-native';
import {
  EnvironmentalLight,
  FilamentScene,
  FilamentView,
  Light,
  Skybox,
  useFilamentContext,
  useModel,
  useSyncSharedValue,
  type Entity,
  type DynamicResolutionOptions,
  type FilamentInstance,
  type Float3,
  type FrameInfo,
  type NameComponentManager,
  type TransformManager,
} from 'react-native-filament';
import type {SharedValue} from 'react-native-reanimated';
import {useRunOnJS, useSharedValue, type ISharedValue} from 'react-native-worklets-core';
import city from './waterfront.json';
import {BIKE_IDS, bikeTelemetry, isBike} from './bikes';
import supercars from './supercars.json';
import {
  cameraClearance,
  createWorld,
  restoreLocation,
  groundHeight,
  galleriaActivity,
  galleriaHeight,
  harborAction,
  interactHarbor,
  isInsideGalleria,
  jump,
  SIMULATION_STEP,
  startCampaign,
  endCampaign,
  advanceJob,
  canAdvanceJob,
  missionCanStart,
  dispatchVehicle,
  stepWorld,
  startNitro,
  interactWithVehicle,
  restorePersonalVehicle,
  vehicleAtDoor,
  type World,
  type HarborAction,
  type HarborStage,
} from './simulation';
import {CROSSING_PEDESTRIAN, PEDESTRIAN_COUNT} from './pedestrians';
import {CAMPAIGN, PUBLIC_HELIPAD, VEHICLES, type MissionId, type VehicleId} from './campaign';
import type {OwnedPickup, SavedLocation} from './progress';
import {
  attackPeople, COUNTER_LENGTH, createPeople, createTraffic, KNOCKDOWN_SECONDS, PUBLIC_HELICOPTER_INDEX, TRAFFIC_COUNT,
  updatePerson, updateTraffic, weaponInfo, type StreetAction, type Weapon,
} from './streetLife';

const CITY_MODEL = {uri: 'open-city/city_block.glb'};
const COURIER_MODEL = {uri: 'open-city/courier.glb'};
const HERO_MODEL = {uri: 'open-city/hero.glb'};
const RUNNER_MODEL = {uri: 'open-city/runner.glb'};
const CAR_MODEL = {uri: 'open-city/car.glb'};
const CHECKPOINT_MODEL = {uri: 'open-city/checkpoint.glb'};
const FLEET_MODEL = {uri: 'open-city/supercar_fleet.glb'};
const BOOST_FLAME_MODEL = {uri: 'open-city/nitro_flame.glb'};
const FLEET_EXHAUST = {
  touring: supercars[2],
  apex: supercars[1],
};
const OTHER_EXHAUST = {
  ferrari: {exhausts: [-0.165, 0, 0.165], exhaustY: 0.33, length: 4.52},
  scooter: {exhausts: [0.24], exhaustY: 0.31, length: 2.00},
  pickup: {exhausts: [0.66], exhaustY: 0.33, length: 4.72},
};
const GUN_MODEL = {uri: 'open-city/service_rifle.glb'};
const TRACE_MODEL = {uri: 'open-city/shot_trace.glb'};
const FLASH_MODEL = {uri: 'open-city/shot_flash.glb'};
const RING_MODEL = {uri: 'open-city/mission_ring.glb'};
const SCOOTER_MODEL = {uri: 'open-city/dispatch_scooter.glb'};
const PICKUP_MODEL = {uri: 'open-city/dispatch_pickup.glb'};
const BOAT_MODEL = {uri: 'open-city/dispatch_boat.glb'};
const HELICOPTER_MODEL = {uri: 'open-city/dispatch_helicopter.glb'};
const ROTOR_MODEL = {uri: 'open-city/helicopter_rotor.glb'};
const RIPPLE_MODEL = {uri: 'open-city/ripple.glb'};
const VERTICAL: [number, number, number] = [0, 1, 0];
const AXLE: Float3 = [1, 0, 0];
const PEDESTRIANS_PER_MODEL = 12;
const PEDESTRIAN_INSTANCES = {instanceCount: PEDESTRIANS_PER_MODEL, shouldReleaseSourceData: false};
const BOOST_FLAME_INSTANCES = {instanceCount: 3};
const HELICOPTER_INSTANCES = {instanceCount: 2};
const IBL_SOURCE = {uri: 'RNF_default_env_ibl.ktx'};
const SCENE_RESOLUTION: DynamicResolutionOptions = {enabled: true, homogeneousScaling: true, minScale: [0.66, 0.66]};
const PERFORMANCE_RESOLUTION: DynamicResolutionOptions = {
  enabled: true, homogeneousScaling: true, minScale: [0.52, 0.52], maxScale: [0.82, 0.82],
};
export const CITY_ASSET_COUNT = 19;
export type StreetSound = 'swing' | 'punch' | 'gun' | 'splash';
export type JobCommand = {serial: number; id: MissionId | null; attempt: number; checkpoint: number; remaining: number;
  resume?: boolean; harborStage?: HarborStage};
export type VehicleCommand = {serial: number; vehicle: VehicleId; pad: number};

export type GameHud = {
  walking: boolean;
  canInteract: boolean;
  vehicleLabel: string;
  exitRequested: boolean;
  exitBlocked: boolean;
  x: number;
  z: number;
  yaw: number;
  carX: number;
  carZ: number;
  pace: number;
  steps: number;
  speed: number;
  nitro: number;
  nitroSeconds: number;
  boosting: boolean;
  swimming: boolean;
  hit: boolean;
  knockdown: boolean;
  streetSound: StreetSound;
  streetSoundId: number;
  attempt: number;
  mission: World['mission'];
  checkpoint: number;
  remaining: number;
  missionId: MissionId | null;
  jobSerial: number;
  nearbyMission: MissionId | null;
  objectiveAction: boolean;
  vehicle: VehicleId;
  altitude: number;
  dispatchSerial: number;
  dispatchSucceeded: boolean;
  carYaw: number;
  personalVehicle: boolean;
  personalParking: {x: number; z: number} | null;
  bikeCharge: number;
  bikeSteering: number;
  health: number;
  hurt: boolean;
  recovered: number;
  activity: string;
  harborStage: HarborStage;
  harborAction: HarborAction;
  insideMall: boolean;
  upperFloor: boolean;
};

type SceneProps = {
  joystick: SharedValue<{x: number; y: number}>;
  orbit: SharedValue<number>;
  pitch: SharedValue<number>;
  autoRun: SharedValue<boolean>;
  throttle: SharedValue<number>;
  brake: SharedValue<number>;
  steerLeft: SharedValue<number>;
  steerRight: SharedValue<number>;
  climb: SharedValue<number>;
  nitroRequest: SharedValue<number>;
  paused: ISharedValue<boolean>;
  interaction: ISharedValue<number>;
  jobCommand: ISharedValue<JobCommand>;
  vehicleCommand: ISharedValue<VehicleCommand>;
  availableJobs: ISharedValue<MissionId[]>;
  initialPickup: OwnedPickup | null;
  initialLocation: SavedLocation | null;
  allowSavedVehicle: boolean;
  descend: SharedValue<number>;
  trigger: SharedValue<{held: boolean; id: number}>;
  engineLevel: ISharedValue<number>;
  streetAction: ISharedValue<StreetAction>;
  equippedWeapon: ISharedValue<Weapon>;
  harborInteraction: ISharedValue<number>;
  resumeHarborStage: HarborStage;
  performanceMode: boolean;
  onHud: (hud: GameHud) => void;
  onAssetsLoaded: (count: number) => void;
};

function setPose(manager: TransformManager, entity: Entity, x: number, y: number, z: number, yaw: number) {
  'worklet';
  manager.setEntityRotation(entity, yaw, VERTICAL, false);
  manager.setEntityPosition(entity, [x, y, z], true);
}

function setTiltedPose(manager: TransformManager, entity: Entity, x: number, y: number, z: number, yaw: number, tilt: number, roll = 0) {
  'worklet';
  manager.setEntityRotation(entity, tilt, AXLE, false);
  if (roll) manager.setEntityRotation(entity, roll, [0, 0, 1], true);
  manager.setEntityRotation(entity, yaw, VERTICAL, true);
  manager.setEntityPosition(entity, [x, y, z], true);
}

function interpolateAngle(from: number, to: number, amount: number) {
  'worklet';
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * amount;
}

type Actor = {entity: Entity; animator: ReturnType<FilamentInstance['createAnimator']>; idle: number; walk: number; run: number;
  walkDuration: number; runDuration: number; jump: number; jumpDuration: number; punch: number; punchDuration: number;
  talk: number; aim: number; fire: number; fireDuration: number};

function actor(instance: FilamentInstance, names: NameComponentManager): Actor {
  const animator = instance.createAnimator(names);
  let idle = 0;
  let walk = 0;
  let run = 0;
  let jumpClip = -1;
  let punch = -1;
  let talk = -1;
  let aim = -1;
  let fire = -1;
  for (let i = 0; i < animator.getAnimationCount(); i += 1) {
    const name = animator.getAnimationName(i);
    if (name.endsWith('_Idle')) idle = i;
    if (name.endsWith('_Walk')) walk = i;
    if (name.endsWith('_Run')) run = i;
    if (name.endsWith('_Jump')) jumpClip = i;
    if (name.endsWith('_Punch')) punch = i;
    if (name.endsWith('_Talk')) talk = i;
    if (name.endsWith('_Aim')) aim = i;
    if (name.endsWith('_RifleFire')) fire = i;
  }
  return {entity: instance.getRoot(), animator, idle, walk, run, jump: jumpClip, punch, talk, aim, fire,
    fireDuration: fire >= 0 ? animator.getAnimationDuration(fire) : 0,
    jumpDuration: jumpClip >= 0 ? animator.getAnimationDuration(jumpClip) : 0,
    punchDuration: punch >= 0 ? animator.getAnimationDuration(punch) : 0,
    walkDuration: animator.getAnimationDuration(walk), runDuration: animator.getAnimationDuration(run)};
}

function animate(actorData: Actor, clip: number, time: number) {
  'worklet';
  actorData.animator.applyAnimation(clip, time);
  actorData.animator.updateBoneMatrices();
}

function createDrawState(world: World) {
  return {
    frameTime: 0,
    hudTime: 0.1,
    interaction: 0,
    nitroRequest: 0,
    flameCount: -1,
    aspect: 0,
    lens: 28,
    targetLens: 28,
    marker: '',
    ring: '',
    serial: 0,
    dispatchSerial: 0,
    dispatchSucceeded: false,
    nearbyMission: null as MissionId | null,
    scanIn: 0,
    harborInteraction: 0,
    heroX: world.heroX,
    heroZ: world.heroZ,
    heroYaw: world.heroYaw,
    carX: world.carX,
    carZ: world.carZ,
    carYaw: world.carYaw,
    altitude: world.altitude,
    cameraYaw: world.walkingYaw,
    cameraLocked: false,
    cameraPitch: 0,
    cameraX: world.heroX - Math.sin(world.walkingYaw) * 6,
    cameraY: 4,
    cameraZ: world.heroZ - Math.cos(world.walkingYaw) * 6,
    time: 0,
    peopleTime: 0.04,
    slowFrames: 0,
    smoothFrames: 0,
    reduceDetail: false,
    peopleTick: 0,
    peopleVisible: Array<boolean>(PEDESTRIAN_COUNT).fill(false),
    peopleSlots: Array<number>(PEDESTRIANS_PER_MODEL * 2).fill(-2),
    trafficVisible: Array<boolean>(TRAFFIC_COUNT + 1).fill(true),
    trafficRenderX: Array<number>(TRAFFIC_COUNT + 1).fill(NaN),
    trafficRenderZ: Array<number>(TRAFFIC_COUNT + 1).fill(NaN),
    trafficRenderYaw: Array<number>(TRAFFIC_COUNT + 1).fill(NaN),
    trafficTime: 0,
    door: -1,
    parkedBackup: null as World['trafficReturn'],
    handledAction: 0,
    handledTrigger: 0,
    punchTime: 0,
    jumpTime: 0,
    jumpHeld: false,
    jumpHoldTime: 0,
    attackCooldown: 0,
    hitTime: 0,
    knockdownTime: 0,
    aimKick: 0,
    health: 200,
    hurtTime: 0,
    healDelay: 0,
    recovered: 0,
    rotorAngle: 0,
    visibleWeapon: 'fists' as Weapon,
    weaponsPlaced: false,
    heroLean: 0,
    lastHeroHeading: world.heroYaw,
    streetSound: 'punch' as StreetSound,
    streetSoundId: 0,
    pulseTime: 0,
    pulseX: 0,
    pulseY: 0,
    pulseZ: 0,
    pulseYaw: 0,
    shotPitch: 0,
    pulseRange: 1,
    effectVisible: true,
    flashVisible: true,
    rippleTime: 0,
    rippleX: 0,
    rippleZ: 0,
    rippleVisible: true,
    renderedWalking: false,
    carPlaced: false,
    visibleBikeRider: 'unplaced',
    visibleCar: 'ferrari' as VehicleId,
    vehicleModelsPlaced: false,
    renderedAltitude: 0,
    renderedRoll: 0,
    renderedCarX: 0,
    renderedCarZ: 0,
    renderedCarYaw: 0,
    wheelSpin: 0,
    wheelSteer: 0,
    heroClip: -1,
    previousClip: -1,
    previousClipTime: 0,
    heroClipTime: 0,
    heroBlend: 1,
  };
}

function SceneContent(props: SceneProps) {
  const [dayPhase, setDayPhase] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setDayPhase(phase => (phase + 1) % 3), 90_000);
    return () => clearInterval(timer);
  }, []);
  const skyColor = dayPhase === 0 ? '#a7c4d7' : dayPhase === 1 ? '#82b7d6' : '#202b4b';
  const sunIntensity = dayPhase === 0 ? 40_000 : dayPhase === 1 ? 58_000 : 4_500;
  const environmentIntensity = dayPhase === 0 ? 20_000 : dayPhase === 1 ? 24_000 : 7_000;
  const {camera, view, transformManager, nameComponentManager} = useFilamentContext();
  const cityModel = useModel(CITY_MODEL);
  const heroModel = useModel(HERO_MODEL, {shouldReleaseSourceData: false});
  const couriers = useModel(COURIER_MODEL, PEDESTRIAN_INSTANCES);
  const runners = useModel(RUNNER_MODEL, PEDESTRIAN_INSTANCES);
  const bikeModel = useModel({uri: 'open-city/player_bikes_placeholder.glb'});
  const bikeAsset = bikeModel.state === 'loaded' ? bikeModel.asset : undefined;
  const bikeParts = useMemo(() => {
    if (!bikeAsset) return undefined;
    const result = BIKE_IDS.map(id => ({id, body: bikeAsset.getFirstEntityByName(id), rider: bikeAsset.getFirstEntityByName(id + '_rider')}));
    if (result.some(item => !item.body || !item.rider)) return undefined;
    return result;
  }, [bikeAsset]);
  const car = useModel(CAR_MODEL);
  const marker = useModel(CHECKPOINT_MODEL);
  const fleet = useModel(FLEET_MODEL);
  const boostFlame = useModel(BOOST_FLAME_MODEL, BOOST_FLAME_INSTANCES);
  const gun = useModel(GUN_MODEL);
  const trace = useModel(TRACE_MODEL);
  const flash = useModel(FLASH_MODEL);
  const ring = useModel(RING_MODEL);
  const scooter = useModel(SCOOTER_MODEL);
  const pickup = useModel(PICKUP_MODEL);
  const boat = useModel(BOAT_MODEL);
  const helicopter = useModel(HELICOPTER_MODEL, HELICOPTER_INSTANCES);
  const rotor = useModel(ROTOR_MODEL, HELICOPTER_INSTANCES);
  const rippleModel = useModel(RIPPLE_MODEL);
  const cityAsset = cityModel.state === 'loaded' ? cityModel.asset : undefined;
  const carAsset = car.state === 'loaded' ? car.asset : undefined;
  const courierAsset = couriers.state === 'loaded' ? couriers.asset : undefined;
  const runnerAsset = runners.state === 'loaded' ? runners.asset : undefined;
  const heroAsset = heroModel.state === 'loaded' ? heroModel.asset : undefined;
  const carEntity = car.state === 'loaded' ? car.rootEntity : undefined;
  const markerEntity = marker.state === 'loaded' ? marker.rootEntity : undefined;
  const traceEntity = trace.state === 'loaded' ? trace.rootEntity : undefined;
  const flashEntity = flash.state === 'loaded' ? flash.rootEntity : undefined;
  const ringEntity = ring.state === 'loaded' ? ring.rootEntity : undefined;
  const rippleEntity = rippleModel.state === 'loaded' ? rippleModel.rootEntity : undefined;
  const gunEntity = gun.state === 'loaded' ? gun.rootEntity : undefined;
  const scooterEntity = scooter.state === 'loaded' ? scooter.rootEntity : undefined;
  const pickupEntity = pickup.state === 'loaded' ? pickup.rootEntity : undefined;
  const boatEntity = boat.state === 'loaded' ? boat.rootEntity : undefined;
  const helicopterAsset = helicopter.state === 'loaded' ? helicopter.asset : undefined;
  const rotorAsset = rotor.state === 'loaded' ? rotor.asset : undefined;
  const helicopterParts = useMemo(() => {
    if (!helicopterAsset || !rotorAsset) return undefined;
    const bodies = helicopterAsset.getAssetInstances();
    const rotors = rotorAsset.getAssetInstances();
    return {personal: bodies[0].getRoot(), trainer: bodies[1].getRoot(), mainRotor: rotors[0].getRoot(), trainerRotor: rotors[1].getRoot()};
  }, [helicopterAsset, rotorAsset]);
  const helicopterEntity = helicopterParts?.personal;
  const fleetAsset = fleet.state === 'loaded' ? fleet.asset : undefined;
  const flameAsset = boostFlame.state === 'loaded' ? boostFlame.asset : undefined;
  const flames = useMemo(() => flameAsset?.getAssetInstances().map(instance => instance.getRoot()), [flameAsset]);
  const fleetRigs = useMemo(() => {
    if (!fleetAsset) return undefined;
    const loadRig = (name: string) => {
      const entity = fleetAsset.getFirstEntityByName(name);
      if (!entity) return null;
      const wheels = ['fl', 'fr', 'rl', 'rr'].flatMap((corner, index) => {
        const turn = fleetAsset.getFirstEntityByName(name + '_' + corner + '_turn');
        const spin = fleetAsset.getFirstEntityByName(name + '_' + corner + '_spin');
        if (!turn || !spin) return [];
        return [{turn, spin, front: index < 2, origin: transformManager.getTransform(turn).translation}];
      });
      return {entity, wheels};
    };
    const traffic = supercars.map(spec => loadRig(spec.id));
    const apex = loadRig('owned_apex');
    const touring = loadRig('owned_touring');
    if (!apex || !touring || traffic.some(rig => !rig)) return undefined;
    return {apex, touring, traffic: traffic.filter((rig): rig is NonNullable<typeof rig> => rig !== null)};
  }, [fleetAsset, transformManager]);
  const vehicleEntities = useMemo(() => {
    if (!bikeParts || !carEntity || !fleetRigs || !scooterEntity || !pickupEntity || !boatEntity || !helicopterEntity) return undefined;
    return {superbike: bikeParts[0].body!, naked: bikeParts[1].body!, scooter: bikeParts[2].body!, cruiser: bikeParts[3].body!, ferrari: carEntity, touring: fleetRigs.touring.entity,
      pickup: pickupEntity, apex: fleetRigs.apex.entity, boat: boatEntity, helicopter: helicopterEntity};
  }, [bikeParts, boatEntity, carEntity, fleetRigs, helicopterEntity, pickupEntity, scooterEntity]);
  const trafficEntities = useMemo(() => {
    if (!fleetRigs || !helicopterParts) return undefined;
    return [...fleetRigs.traffic.map(rig => rig.entity), helicopterParts.trainer];
  }, [fleetRigs, helicopterParts]);
  const assetsLoaded = [bikeAsset, cityAsset, carAsset, courierAsset, runnerAsset, heroAsset, markerEntity,
    fleetAsset, flameAsset, gunEntity, traceEntity, flashEntity, rippleEntity, ringEntity,
    scooterEntity, pickupEntity, boatEntity, helicopterAsset, rotorAsset].filter(Boolean).length;
  const {onAssetsLoaded} = props;
  useEffect(() => onAssetsLoaded(assetsLoaded), [assetsLoaded, onAssetsLoaded]);
  const characterSet = useMemo(() => {
    if (!courierAsset || !runnerAsset || !heroAsset) return undefined;
    const male = courierAsset.getAssetInstances().map(item => actor(item, nameComponentManager));
    const female = runnerAsset.getAssetInstances().map(item => actor(item, nameComponentManager));
    const hero = actor(heroAsset.getAssetInstances()[0], nameComponentManager);
    const people = male.flatMap((item, index) => [item, female[index]]);
    return {hero, people, hand: heroAsset.getFirstEntityByName('Palm.R')};
  }, [courierAsset, runnerAsset, heroAsset, nameComponentManager]);
  const wheels = useMemo(() => {
    if (!carAsset) return [];
    return ['fl', 'fr', 'rl', 'rr'].flatMap((suffix, index) => {
      const turn = carAsset.getFirstEntityByName(`steer_${suffix}`);
      const spin = carAsset.getFirstEntityByName(`spin_${suffix}`);
      if (!turn || !spin) return [];
      return [{turn, spin, front: index < 2, origin: transformManager.getTransform(turn).translation}];
    });
  }, [carAsset, transformManager]);
  const initialWorld = useMemo(() => {
    const world = createWorld(props.resumeHarborStage, props.initialPickup);
    if (props.initialLocation) restoreLocation(world, props.initialLocation, props.allowSavedVehicle);
    return world;
  }, [props.resumeHarborStage, props.initialPickup, props.initialLocation, props.allowSavedVehicle]);
  const initialDrawState = useMemo(() => createDrawState(initialWorld), [initialWorld]);
  const initialPeople = useMemo(createPeople, []);
  const initialTraffic = useMemo(createTraffic, []);
  const simulation = useSharedValue(initialWorld);
  const drawState = useSharedValue(initialDrawState);
  const peopleState = useSharedValue(initialPeople);
  const trafficState = useSharedValue(initialTraffic);
  const stick = useSyncSharedValue(props.joystick);
  const orbit = useSyncSharedValue(props.orbit);
  const pitch = useSyncSharedValue(props.pitch);
  const autoRun = useSyncSharedValue(props.autoRun);
  const throttle = useSyncSharedValue(props.throttle);
  const brake = useSyncSharedValue(props.brake);
  const steerLeft = useSyncSharedValue(props.steerLeft);
  const steerRight = useSyncSharedValue(props.steerRight);
  const climb = useSyncSharedValue(props.climb);
  const nitroRequest = useSyncSharedValue(props.nitroRequest);
  const descend = useSyncSharedValue(props.descend);
  const trigger = useSyncSharedValue(props.trigger);
  const {paused, interaction, jobCommand, vehicleCommand, availableJobs, engineLevel, streetAction, equippedWeapon,
    harborInteraction, performanceMode, onHud} = props;
  const publish = useRunOnJS(onHud, [onHud]);

  const renderFrame = useCallback(({timeSinceLastFrame}: FrameInfo) => {
    'worklet';
    if (!cityAsset || !characterSet || !vehicleEntities || !fleetRigs || !flames || !markerEntity ||
      !trafficEntities || !helicopterParts || !traceEntity || !flashEntity ||
      !rippleEntity || !gunEntity || !ringEntity) {
      return;
    }
    const previous = drawState.value;
    const world = simulation.value;
    const people = peopleState.value;
    const traffic = trafficState.value;
    const aspect = view.getAspectRatio();
    if (!(aspect > 0)) {
      return;
    }
    if (aspect !== previous.aspect) {
      camera.setLensProjection(previous.lens, aspect, 0.36, 620);
      previous.aspect = aspect;
    }
    if (paused.value) {
      previous.frameTime = 0;
      previous.nitroRequest = nitroRequest.value;
      previous.handledAction = streetAction.value.id;
      previous.handledTrigger = trigger.value.id;
      previous.harborInteraction = harborInteraction.value;
      return;
    }

    const dt = Math.min(4 * SIMULATION_STEP, Math.max(0, timeSinceLastFrame));
    // Adapt crowd and traffic detail only after sustained changes, avoiding rapid quality oscillation.
    if (timeSinceLastFrame > 0.045) {
      previous.slowFrames += dt;
      previous.smoothFrames = 0;
      if (previous.slowFrames > 2) previous.reduceDetail = true;
    } else {
      previous.slowFrames = Math.max(0, previous.slowFrames - dt * 0.5);
      if (timeSinceLastFrame < 0.024) previous.smoothFrames += dt;
      else previous.smoothFrames = 0;
      if (previous.smoothFrames > 10) previous.reduceDetail = false;
    }
    const reducedDetail = performanceMode || previous.reduceDetail;
    const wasHurt = previous.hurtTime > 0;
    previous.hurtTime = Math.max(0, previous.hurtTime - dt);
    previous.healDelay = Math.max(0, previous.healDelay - dt);
    if (previous.healDelay === 0) previous.health = Math.min(200, previous.health + 12 * dt);
    previous.time += dt;
    previous.attackCooldown = Math.max(0, previous.attackCooldown - dt);
    previous.hitTime = Math.max(0, previous.hitTime - dt);
    previous.knockdownTime = Math.max(0, previous.knockdownTime - dt);
    previous.aimKick = Math.max(0, previous.aimKick - dt);
    previous.punchTime = Math.max(0, previous.punchTime - dt);
    previous.jumpTime = Math.max(0, previous.jumpTime - dt);
    previous.pulseTime = Math.max(0, previous.pulseTime - dt);
    previous.rippleTime = Math.max(0, previous.rippleTime - dt);
    const command = jobCommand.value;
    const request = vehicleCommand.value;
    const switching = interaction.value !== previous.interaction;
    const restarting = command.serial !== previous.serial;
    const dispatching = request.serial !== previous.dispatchSerial;
    const trainerDistance = world.trafficSeat === PUBLIC_HELICOPTER_INDEX && world.walking
      ? Math.hypot(world.heroX - world.carX, world.heroZ - world.carZ) : 0;
    const trainerReleased = trainerDistance > 48 ||
      trainerDistance > 18 && Math.hypot(world.heroX - PUBLIC_HELIPAD.x, world.heroZ - PUBLIC_HELIPAD.z) < 11;
    if (trainerReleased) restorePersonalVehicle(world, traffic);
    if (previous.health === 0) {
      world.heroX = city.spawn.x;
      world.heroZ = city.spawn.z;
      world.stride = 0;
      world.heroPace = 0;
      world.lift = 0;
      world.verticalSpeed = 0;
      world.leapSpeed = 0;
      previous.heroX = world.heroX;
      previous.heroZ = world.heroZ;
      previous.health = 200;
      previous.recovered += 1;
      for (const person of people) {
        person.windup = 0;
        person.defend = 0;
      }
    }
    if (restarting) {
      previous.serial = command.serial;
      if (command.id && (command.resume || missionCanStart(world, command.id))) {
        if (world.trafficSeat >= 0) {
          if (!world.walking) {
            world.heroX = world.carX;
            world.heroZ = world.carZ;
            world.walking = true;
          }
          restorePersonalVehicle(world, traffic);
        }
        startCampaign(world, command.id, command.attempt, command.checkpoint, command.remaining, command.resume);
        const saved = props.initialLocation;
        if (command.resume && saved && (!CAMPAIGN[command.id].loaner || saved.walking || saved.vehicle === world.vehicle))
          restoreLocation(world, saved, props.allowSavedVehicle || !!world.loanerReturn);
      } else if (!command.id) {
        endCampaign(world, command.harborStage);
      }
    } else if (switching) {
      interactWithVehicle(world, traffic);
    }
    if (dispatching) {
      previous.dispatchSerial = request.serial;
      previous.dispatchSucceeded = dispatchVehicle(world, request.vehicle, traffic, request.pad);
    }
    const boostRequest = nitroRequest.value;
    if (boostRequest !== previous.nitroRequest) {
      previous.nitroRequest = boostRequest;
      if (!switching && !restarting && !dispatching) startNitro(world);
    }
    if (restarting || switching || dispatching || trainerReleased) {
      previous.carPlaced = false;
      previous.interaction = interaction.value;
      previous.hudTime = 0.1;
      previous.heroX = world.heroX;
      previous.heroZ = world.heroZ;
      previous.heroYaw = world.heroYaw;
      previous.carX = world.carX;
      previous.carZ = world.carZ;
      previous.carYaw = world.carYaw;
      previous.altitude = world.altitude;
    }

    const input = stick.value;
    const orbitAngle = orbit.value;
    const gas = throttle.value;
    const reverse = brake.value;
    const steeringInput = steerRight.value - steerLeft.value;
    const lifting = climb.value > 0;
    const continuousRun = autoRun.value;
    if (world.walking && lifting && !previous.jumpHeld && jump(world, world.walkingYaw + orbitAngle)) previous.jumpTime = 1;
    previous.jumpHeld = lifting;
    previous.jumpHoldTime = world.walking && lifting ? previous.jumpHoldTime + dt : 0;
    const level = engineLevel.value;
    const wasWalking = world.walking;
    const wasSwimming = world.swimming;
    const oldSoundId = previous.streetSoundId;
    const wasExiting = world.exitRequested;
    const hadPace = world.heroPace > 0.10;
    const lastCheckpoint = world.checkpoint;
    const lastMission = world.mission;
    const oldDoor = previous.door;
    const wasBoosting = world.boosting;
    const harborBefore = world.harborStage;
    const previousHarborAction = harborAction(world);
    const wasInsideMall = world.walking && isInsideGalleria(world.heroX, world.heroZ);
    if (harborInteraction.value !== previous.harborInteraction) {
      previous.harborInteraction = harborInteraction.value;
      if (world.missionId && world.missionId !== 'handoff') advanceJob(world);
      else interactHarbor(world);
    }
    const action = streetAction.value;
    const newAction = action.id !== previous.handledAction;
    if (newAction) {
      previous.handledAction = action.id;
      if (action.kind === 'jump' && jump(world, world.walkingYaw + orbitAngle)) previous.jumpTime = 1;
      if (action.kind === 'rest' && galleriaActivity(world) === 'cafe') previous.health = 200;
    }
    const triggerState = trigger.value;
    const wantsFire = triggerState.held || triggerState.id !== previous.handledTrigger;
    if (wantsFire) previous.handledTrigger = triggerState.id;
    const weapon = equippedWeapon.value;
    const attack = newAction && action.kind === 'attack' && action.weapon === weapon || weapon === 'gun' && wantsFire;
    if (attack && world.walking && !world.swimming && !wasInsideMall && previous.attackCooldown <= 0) {
      const fists = weapon === 'fists';
      const yaw = fists ? world.heroYaw : world.walkingYaw + orbitAngle;
      const shotPitch = fists ? 0 : Math.max(-0.75, Math.min(0.75, previous.cameraPitch * 0.84));
      const strike = attackPeople(people, weapon, world.heroX, world.heroZ, yaw, shotPitch, world.lift);
      world.heroYaw = strike.yaw;
      previous.attackCooldown = weaponInfo[weapon].cooldown;
      previous.punchTime = fists ? 0.38 : 0;
      if (strike.hit) previous.hitTime = 0.24;
      if (strike.downed) previous.knockdownTime = 0.36;
      previous.streetSound = fists ? strike.hit ? 'punch' : 'swing' : 'gun';
      previous.streetSoundId += 1;
      if (!fists) {
        previous.aimKick = weaponInfo.gun.cooldown;
        previous.pulseTime = 0.035;
        previous.pulseX = world.heroX + Math.sin(strike.yaw) * 0.87;
        previous.pulseY = groundHeight(world.heroX, world.heroZ) + world.lift + 1.27;
        previous.pulseZ = world.heroZ + Math.cos(strike.yaw) * 0.87;
        previous.pulseYaw = strike.yaw;
        previous.shotPitch = shotPitch;
        previous.pulseRange = Math.max(0.1, strike.range - 0.87) / Math.cos(shotPitch);
      }
    }
    previous.trafficTime += dt;
    if (previous.trafficTime >= 1 / 20) {
      const parked = world.trafficReturn;
      updateTraffic(traffic, previous.trafficTime, world.walking ? world.heroX : world.carX, world.walking ? world.heroZ : world.carZ,
        parked ? parked.x : world.carX, parked ? parked.z : world.carZ, world.walking, people[CROSSING_PEDESTRIAN], people);
      previous.trafficTime = 0;
    }
    previous.frameTime += dt;
    while (previous.frameTime >= SIMULATION_STEP) {
      previous.heroX = world.heroX;
      previous.heroZ = world.heroZ;
      previous.heroYaw = world.heroYaw;
      previous.carX = world.carX;
      previous.carZ = world.carZ;
      previous.carYaw = world.carYaw;
      previous.altitude = world.altitude;
      stepWorld(world, input.x, input.y, gas, reverse, orbitAngle, level, continuousRun, steeringInput, world.walking ? previous.jumpHoldTime > 0.22 : lifting, traffic, descend.value > 0, people);
      previous.frameTime -= SIMULATION_STEP;
    }
    const alpha = previous.frameTime / SIMULATION_STEP;
    const heroX = previous.heroX + (world.heroX - previous.heroX) * alpha;
    const heroZ = previous.heroZ + (world.heroZ - previous.heroZ) * alpha;
    const heroYaw = interpolateAngle(previous.heroYaw, world.heroYaw, alpha);
    const carX = previous.carX + (world.carX - previous.carX) * alpha;
    const carZ = previous.carZ + (world.carZ - previous.carZ) * alpha;
    const carYaw = interpolateAngle(previous.carYaw, world.carYaw, alpha);
    const hero = characterSet.hero;
    const heroFloor = groundHeight(heroX, heroZ) + world.lift;
    const vehicleMode = VEHICLES[world.vehicle].mode;
    const altitude = previous.altitude + (world.altitude - previous.altitude) * alpha;
    const carFloor = vehicleMode === 'boat' ? city.water.surface + 0.13 + Math.sin(previous.time * 3.4) * 0.05 :
      vehicleMode === 'air' ? Math.max(0.18, groundHeight(carX, carZ)) + altitude : groundHeight(carX, carZ);
    const focusX = world.walking ? heroX : carX;
    const focusZ = world.walking ? heroZ : carZ;
    const insideMall = world.walking && isInsideGalleria(world.heroX, world.heroZ);
    const drawnWeapon = world.walking && !world.swimming && !insideMall ? weapon : 'fists';
    const bodyYaw = drawnWeapon === 'gun' ? world.walkingYaw + orbitAngle : heroYaw;
    const roll = !world.walking && isBike(world.vehicle) ? bikeTelemetry(world.vehicle, world.speed, world.steering).lean : !world.walking && vehicleMode === 'road' ? world.steering * Math.min(0.045, Math.abs(world.speed) * 0.002) : 0;
    const upperFloor = insideMall && galleriaHeight(world.heroX, world.heroZ) > 1.45;
    const sprintBlend = Math.max(0, Math.min(1, (world.heroPace - 2.16) / 2.75));
    const turn = heroYaw - previous.lastHeroHeading;
    const turnLean = Math.max(-0.23, Math.min(0.23, Math.atan2(Math.sin(turn), Math.cos(turn)) * 1.7)) * sprintBlend;
    previous.heroLean += (turnLean - previous.heroLean) * Math.min(1, dt * 10);
    previous.lastHeroHeading = heroYaw;
    if (world.swimming && !wasSwimming) {
      previous.streetSound = 'splash';
      previous.streetSoundId += 1;
    }
    if (world.swimming && previous.rippleTime === 0 && (!wasSwimming || world.heroPace > 0.2)) {
      previous.rippleTime = 0.7;
      previous.rippleX = heroX;
      previous.rippleZ = heroZ;
    }
    transformManager.openLocalTransformTransaction();
    try {
      if (!previous.vehicleModelsPlaced || world.vehicle !== previous.visibleCar) {
        for (const [id, entity] of Object.entries(vehicleEntities)) {
          if (id !== world.vehicle) transformManager.setEntityPosition(entity, [0, -120, 0], false);
        }
        previous.vehicleModelsPlaced = true;
        previous.visibleCar = world.vehicle;
        previous.carPlaced = false;
      }
      if (world.walking || previous.renderedWalking) {
        if (world.swimming) {
          setTiltedPose(transformManager, hero.entity, heroX, heroFloor + 0.46 + Math.sin(previous.time * 4) * 0.07,
            heroZ, heroYaw, 0.86);
        } else if (world.walking && sprintBlend > 0) {
          setTiltedPose(transformManager, hero.entity, heroX, heroFloor, heroZ, bodyYaw, sprintBlend * 0.14, previous.heroLean);
        } else {
          setPose(transformManager, hero.entity, heroX, world.walking ? heroFloor : -12, heroZ, bodyYaw);
        }
      }
      previous.renderedWalking = world.walking;
      const ridingBike = !world.walking && isBike(world.vehicle) ? world.vehicle : '';
      if (bikeParts) {
        if (previous.visibleBikeRider !== ridingBike) {
          for (const part of bikeParts) if (part.id !== ridingBike) transformManager.setEntityPosition(part.rider!, [0, -120, 0], false);
          if (previous.visibleBikeRider === 'unplaced') transformManager.setEntityPosition(scooterEntity!, [0, -120, 0], false);
          previous.visibleBikeRider = ridingBike;
        }
        const rider = bikeParts.find(part => part.id === ridingBike);
        if (rider) setTiltedPose(transformManager, rider.rider!, carX, carFloor, carZ, carYaw, 0, roll);
      }
      if (!previous.carPlaced || previous.renderedCarX !== carX || previous.renderedCarZ !== carZ ||
        previous.renderedCarYaw !== carYaw || previous.renderedAltitude !== carFloor || previous.renderedRoll !== roll) {
        const carEntity = world.trafficSeat >= 0 ? trafficEntities[world.trafficSeat] : vehicleEntities[world.vehicle];
        if (roll) setTiltedPose(transformManager, carEntity, carX, carFloor + 0.022, carZ, carYaw, 0, roll);
        else setPose(transformManager, carEntity, carX, carFloor + 0.012, carZ, carYaw);
        previous.carPlaced = true;
        previous.renderedCarX = carX;
        previous.renderedCarZ = carZ;
        previous.renderedCarYaw = carYaw;
        previous.renderedAltitude = carFloor;
        previous.renderedRoll = roll;
      }
      const spinning = Math.abs(world.speed) > 0.02;
      const steeringChanged = Math.abs(previous.wheelSteer - world.steering) > 0.002;
      const activeWheels = world.trafficSeat >= 0 ? fleetRigs.traffic[world.trafficSeat]?.wheels :
        world.vehicle === 'apex' ? fleetRigs.apex.wheels : world.vehicle === 'touring' ? fleetRigs.touring.wheels :
          world.vehicle === 'ferrari' ? wheels : undefined;
      if (activeWheels && (spinning || steeringChanged || switching || restarting)) {
        previous.wheelSpin = (previous.wheelSpin + world.speed / 0.35 * dt) % (Math.PI * 2);
        previous.wheelSteer = world.steering;
        for (const wheel of activeWheels) {
          if (wheel.front) setPose(transformManager, wheel.turn, ...wheel.origin, -world.steering * 0.37);
          if (spinning) transformManager.setEntityRotation(wheel.spin, previous.wheelSpin, AXLE, false);
        }
      }
      const ports = !world.walking && world.boosting && vehicleMode === 'road'
        ? world.trafficSeat >= 0 ? supercars[world.trafficSeat] :
          world.vehicle === 'apex' || world.vehicle === 'touring' ? FLEET_EXHAUST[world.vehicle] :
            world.vehicle === 'ferrari' || world.vehicle === 'pickup' || world.vehicle === 'scooter' ? OTHER_EXHAUST[world.vehicle] : undefined
        : undefined;
      const flameCount = ports ? ports.exhausts.length : 0;
      if (ports && flameCount) {
        const frontX = Math.sin(carYaw);
        const frontZ = Math.cos(carYaw);
        const tail = ports.length * 0.5 + 0.07;
        for (let index = 0; index < flameCount; index += 1) {
          const side = ports.exhausts[index];
          const t = previous.time + index * 0.031;
          const stretch = 1.02 + Math.sin(t * 61) * 0.28 + Math.sin(t * 113) * 0.13;
          const width = 0.77 + Math.sin(t * 73) * 0.14;
          const flame = flames[index];
          transformManager.setEntityScale(flame, [width, width, stretch], false);
          transformManager.setEntityRotation(flame, carYaw, VERTICAL, true);
          transformManager.setEntityPosition(flame,
            [carX - frontX * tail + frontZ * side, carFloor + ports.exhaustY + side * roll, carZ - frontZ * tail - frontX * side], true);
        }
      }
      if (previous.flameCount !== flameCount) {
        for (let index = flameCount; index < flames.length; index += 1) {
          transformManager.setEntityPosition(flames[index], [0, -120, 0], false);
        }
        previous.flameCount = flameCount;
      }
      const backup = world.trafficReturn;
      if (switching || restarting || dispatching || trainerReleased) {
        const priorBackup = previous.parkedBackup;
        if (priorBackup && priorBackup.vehicle !== world.vehicle) {
          transformManager.setEntityPosition(vehicleEntities[priorBackup.vehicle], [0, -120, 0], false);
        }
        if (backup) {
          const seatModel = vehicleEntities[world.vehicle];
          if (world.vehicle !== backup.vehicle) transformManager.setEntityPosition(seatModel, [0, -120, 0], false);
          const height = VEHICLES[backup.vehicle].mode === 'boat' ? city.water.surface + 0.13 : groundHeight(backup.x, backup.z);
          setPose(transformManager, vehicleEntities[backup.vehicle], backup.x, height, backup.z, backup.yaw);
        }
        previous.parkedBackup = backup;
      }
      const flying = vehicleMode === 'air' && !world.walking;
      if (flying) previous.rotorAngle = (previous.rotorAngle + 24 * dt) % (Math.PI * 2);
      if (world.trafficSeat === PUBLIC_HELICOPTER_INDEX) {
        setPose(transformManager, helicopterParts.trainerRotor, carX + Math.sin(carYaw) * 0.11, carFloor + 1.75,
          carZ + Math.cos(carYaw) * 0.11, carYaw + previous.rotorAngle);
      }
      if (vehicleMode === 'air' && world.trafficSeat < 0) {
        setPose(transformManager, helicopterParts.mainRotor, carX + Math.sin(carYaw) * 0.11, carFloor + 1.75,
          carZ + Math.cos(carYaw) * 0.11, carYaw + previous.rotorAngle);
      } else if (backup?.vehicle === 'helicopter') {
        setPose(transformManager, helicopterParts.mainRotor, backup.x + Math.sin(backup.yaw) * 0.11, groundHeight(backup.x, backup.z) + 1.75,
          backup.z + Math.cos(backup.yaw) * 0.11, backup.yaw);
      } else transformManager.setEntityPosition(helicopterParts.mainRotor, [0, -120, 0], false);
      for (let index = 0; index < trafficEntities.length; index += 1) {
        const entity = trafficEntities[index];
        const movingCar = traffic[index];
        if (movingCar.state === 'claimed') {
          previous.trafficRenderX[index] = NaN;
          continue;
        }
        const range = insideMall ? 38 : reducedDetail ? 86 : 120;
        const nearby = Math.abs(movingCar.x - focusX) < range && Math.abs(movingCar.z - focusZ) < range;
        if (nearby) {
          const advance = movingCar.speed * previous.trafficTime;
          const x = movingCar.x + Math.sin(movingCar.yaw) * advance;
          const z = movingCar.z + Math.cos(movingCar.yaw) * advance;
          const changed = !previous.trafficVisible[index] || previous.trafficRenderX[index] !== x ||
            previous.trafficRenderZ[index] !== z || previous.trafficRenderYaw[index] !== movingCar.yaw;
          const floor = changed || index === PUBLIC_HELICOPTER_INDEX ? groundHeight(x, z) : 0;
          if (changed) {
            setPose(transformManager, entity, x, floor, z, movingCar.yaw);
            previous.trafficRenderX[index] = x;
            previous.trafficRenderZ[index] = z;
            previous.trafficRenderYaw[index] = movingCar.yaw;
          }
          if (index < TRAFFIC_COUNT && movingCar.speed > 0.3 && !insideMall &&
            Math.abs(movingCar.x - focusX) < 30 && Math.abs(movingCar.z - focusZ) < 30) {
            const angle = ((movingCar.distance + advance) / 0.35) % (Math.PI * 2);
            for (const wheel of fleetRigs.traffic[index].wheels) {
              transformManager.setEntityRotation(wheel.spin, angle, AXLE, false);
            }
          }
          if (index === PUBLIC_HELICOPTER_INDEX && changed) {
            setPose(transformManager, helicopterParts.trainerRotor, x, floor + 1.75, z + 0.11, movingCar.yaw);
          }
        } else if (previous.trafficVisible[index]) {
          transformManager.setEntityPosition(entity, [0, -12, 0], false);
          if (index === PUBLIC_HELICOPTER_INDEX) transformManager.setEntityPosition(helicopterParts.trainerRotor, [0, -120, 0], false);
        }
        previous.trafficVisible[index] = nearby;
      }
      if (previous.pulseTime > 0) {
        transformManager.setEntityScale(traceEntity, [0.36, 0.36, previous.pulseRange], false);
        transformManager.setEntityRotation(traceEntity, -previous.shotPitch, AXLE, true);
        transformManager.setEntityRotation(traceEntity, previous.pulseYaw, VERTICAL, true);
        transformManager.setEntityPosition(traceEntity, [previous.pulseX,
          previous.pulseY + Math.tan(previous.shotPitch) * 0.48, previous.pulseZ], true);
      } else if (previous.effectVisible) transformManager.setEntityPosition(traceEntity, [0, -12, 0], false);
      previous.effectVisible = previous.pulseTime > 0;
      if (previous.rippleTime > 0) {
        const spread = 0.50 + (0.7 - previous.rippleTime) * 1.9;
        transformManager.setEntityScale(rippleEntity, [spread, 1, spread], false);
        transformManager.setEntityPosition(rippleEntity, [previous.rippleX, city.water.surface + 0.025, previous.rippleZ], true);
      } else if (previous.rippleVisible) {
        transformManager.setEntityPosition(rippleEntity, [0, -12, 0], false);
      }
      previous.rippleVisible = previous.rippleTime > 0;
    } finally {
      transformManager.commitLocalTransformTransaction();
    }

    const job = world.mission === 'running' && world.missionId ? CAMPAIGN[world.missionId] : undefined;
    const objective = job && job.objectives[world.checkpoint];
    const marker = objective ? `${world.missionId}-${world.checkpoint}` : `${world.harborStage}-${insideMall}`;
    if (marker !== previous.marker) {
      const point = objective || (world.harborStage === 'drive' ? city.harbor.bay :
            world.harborStage === 'handoff' ? insideMall ? city.harbor.counter : city.harbor.entrance : undefined);
      const size = objective ? objective.kind === 'gate' ? 1 : 0.57 : world.harborStage === 'drive' ? 0.73 : 0.38;
      transformManager.setEntityScale(markerEntity, [size, size, size], false);
      transformManager.setEntityPosition(markerEntity,
        point ? [point.x, objective && objective.mode === 'air' && objective.kind === 'gate' ? 13 :
          objective && objective.mode === 'boat' ? city.water.surface : groundHeight(point.x, point.z), point.z] : [0, -12, 0], true);
      previous.marker = marker;
    }
    previous.scanIn -= dt;
    if (previous.scanIn <= 0 || restarting || switching || dispatching || trainerReleased) {
      previous.scanIn = 0.13;
      previous.door = vehicleAtDoor(world, traffic);
      let nearest: MissionId | null = null;
      let best = 42;
      if (world.mission !== 'running') {
        for (const id of availableJobs.value) {
          const point = CAMPAIGN[id].start;
          const range = Math.hypot(point.x - focusX, point.z - focusZ);
          if (range < best) {best = range; nearest = id;}
        }
      }
      previous.nearbyMission = nearest && missionCanStart(world, nearest) ? nearest : null;
      const key = nearest || '-';
      if (key !== previous.ring) {
        previous.ring = key;
        if (nearest) {
          const point = CAMPAIGN[nearest].start;
          transformManager.setEntityPosition(ringEntity, [point.x, groundHeight(point.x, point.z), point.z], false);
        } else transformManager.setEntityPosition(ringEntity, [0, -12, 0], false);
      }
    }

    if (world.walking) {
      const moving = world.heroPace > 0.10;
      const jumping = !world.swimming && world.lift > 0 && hero.jump >= 0;
      const punching = previous.punchTime > 0 && hero.punch >= 0;
      const clip = jumping ? hero.jump : punching ? hero.punch : world.swimming && moving ? hero.run :
        !moving ? hero.idle : sprintBlend > 0 ? hero.run : hero.walk;
      if (clip !== previous.heroClip) {
        previous.previousClip = previous.heroClip;
        previous.previousClipTime = previous.heroClipTime;
        previous.heroClip = clip;
        previous.heroClipTime = 0;
        previous.heroBlend = previous.previousClip < 0 || (clip === hero.run && previous.previousClip === hero.walk) ||
          (clip === hero.walk && previous.previousClip === hero.run) ? 1 : 0;
      }
      if (jumping) previous.heroClipTime = Math.min(hero.jumpDuration * 0.99, (1 - previous.jumpTime) * hero.jumpDuration);
      else if (punching) previous.heroClipTime = Math.min(hero.punchDuration * 0.99, (1 - previous.punchTime / 0.38) * hero.punchDuration);
      else if (world.swimming) previous.heroClipTime += dt * 0.85;
      else if (moving) previous.heroClipTime = world.gait * 0.5 * (clip === hero.run ? hero.runDuration : hero.walkDuration);
      else previous.heroClipTime += dt;
      hero.animator.applyAnimation(clip, previous.heroClipTime);
      if (previous.heroBlend < 1) {
        previous.heroBlend = Math.min(1, previous.heroBlend + dt / 0.18);
        previous.previousClipTime += dt;
        hero.animator.applyCrossFade(previous.previousClip, previous.previousClipTime, previous.heroBlend);
      } else if (!world.swimming && !punching && !jumping && sprintBlend > 0 && sprintBlend < 1) {
        hero.animator.applyCrossFade(hero.walk, world.gait * 0.5 * hero.walkDuration, sprintBlend);
      }
      if (drawnWeapon === 'gun' && hero.aim >= 0) {
        const firing = previous.aimKick > 0 && hero.fire >= 0;
        const time = firing ? hero.fireDuration * (1 - previous.aimKick / weaponInfo.gun.cooldown) : 0;
        hero.animator.applyAnimation(firing ? hero.fire : hero.aim, time);
      }
      hero.animator.updateBoneMatrices();
    }
    if (!previous.weaponsPlaced || drawnWeapon !== previous.visibleWeapon) {
      if (drawnWeapon !== 'gun') transformManager.setEntityPosition(gunEntity, [0, -12, 0], false);
      previous.weaponsPlaced = true;
      previous.visibleWeapon = drawnWeapon;
    }
    if (drawnWeapon !== 'fists') {
      const palm = characterSet.hand ? transformManager.getWorldTransform(characterSet.hand).translation :
        [heroX + Math.cos(heroYaw) * 0.26, heroFloor + 0.93, heroZ - Math.sin(heroYaw) * 0.26];
      const firing = previous.aimKick > 0;
      const barrelYaw = firing ? previous.pulseYaw : bodyYaw;
      const barrelPitch = firing ? previous.shotPitch + Math.sin(previous.aimKick * 26) * 0.08 : previous.cameraPitch * 0.84;
      setTiltedPose(transformManager, gunEntity, palm[0], palm[1], palm[2], barrelYaw, -barrelPitch);
      if (previous.pulseTime > 0) {
        const forward = Math.cos(barrelPitch) * 0.63;
        setTiltedPose(transformManager, flashEntity, palm[0] + Math.sin(barrelYaw) * forward,
          palm[1] + Math.sin(barrelPitch) * 0.63 + 0.085, palm[2] + Math.cos(barrelYaw) * forward, barrelYaw, -barrelPitch);
      }
    }
    const flashVisible = drawnWeapon === 'gun' && previous.pulseTime > 0;
    if (!flashVisible && previous.flashVisible) transformManager.setEntityPosition(flashEntity, [0, -120, 0], false);
    previous.flashVisible = flashVisible;
    const peopleRate = reducedDetail ? 15 : 20;
    previous.peopleTime += dt;
    if (previous.peopleTime >= 1 / peopleRate) {
      const peopleDt = Math.floor(previous.peopleTime * peopleRate) / peopleRate;
      previous.peopleTime %= 1 / peopleRate;
      previous.peopleTick = (previous.peopleTick + 1) % 4;
      const peopleRange = reducedDetail ? 39 : 51;
      const poolSize = reducedDetail ? PEDESTRIANS_PER_MODEL - 3 : PEDESTRIANS_PER_MODEL;
      let counterSlots = 2;
      const personalObstacle = world.altitude < 1 ? {x: world.carX, z: world.carZ, yaw: world.carYaw, length: world.roadLength} : null;
      for (let index = 0; index < people.length; index += 1) {
        const pose = people[index];
        const distant = Math.abs(pose.x - focusX) > 62 || Math.abs(pose.z - focusZ) > 62;
        if (distant && !previous.peopleVisible[index] && previous.peopleTick !== index % 4) continue;
        const onFoot = world.walking && !world.swimming && !insideMall;
        const mayCounter = onFoot && world.lift < 0.38 && counterSlots > 0;
        const hitPlayer = updatePerson(pose, index, distant ? peopleDt * 4 : peopleDt, focusX, focusZ, onFoot, previous.time, mayCounter, traffic, personalObstacle);
        if (pose.windup > 0) counterSlots -= 1;
        if (hitPlayer && previous.hurtTime === 0) {
          previous.health = Math.max(0, previous.health - 14);
          previous.hurtTime = 0.55;
          previous.healDelay = 6;
          previous.streetSound = 'punch';
          previous.streetSoundId += 1;
        }
      }
      if (previous.peopleTick % 2 === 1) {
        const candidates: {index: number; distance: number}[] = [];
        for (let index = 0; index < people.length; index += 1) {
          const pose = people[index];
          const dx = pose.x - focusX;
          const dz = pose.z - focusZ;
          const distance = dx * dx + dz * dz;
          if (distance < peopleRange * peopleRange) {
            candidates.push({index, distance: distance - (previous.peopleVisible[index] ? 32 : 0)});
          }
          previous.peopleVisible[index] = false;
        }
        candidates.sort((left, right) => left.distance - right.distance);
        const sides = [0, 0];
        for (const candidate of candidates) {
          const side = candidate.index % 2;
          if (sides[side] >= poolSize) continue;
          sides[side] += 1;
          previous.peopleVisible[candidate.index] = true;
        }
        const slots = previous.peopleSlots;
        for (let index = 0; index < slots.length; index += 1) {
          const current = slots[index];
          if (current >= 0 && !previous.peopleVisible[current]) slots[index] = -2;
        }
        for (const candidate of candidates) {
          if (!previous.peopleVisible[candidate.index] || slots.includes(candidate.index)) continue;
          for (let index = candidate.index % 2; index < slots.length; index += 2) {
            if (slots[index] >= 0) continue;
            slots[index] = candidate.index;
            break;
          }
        }
      }
      transformManager.openLocalTransformTransaction();
      try {
        for (let slot = 0; slot < characterSet.people.length; slot += 1) {
          const index = previous.peopleSlots[slot];
          const person = characterSet.people[slot];
          if (index < 0) {
            if (index === -2) transformManager.setEntityPosition(person.entity, [0, -120, 0], false);
            previous.peopleSlots[slot] = -1;
            continue;
          }
          const pose = people[index];
          const floor = groundHeight(pose.x, pose.z);
          if (pose.child) {
            transformManager.setEntityScale(person.entity, [0.68, 0.68, 0.68], false);
            transformManager.setEntityRotation(person.entity, pose.yaw, VERTICAL, true);
            transformManager.setEntityPosition(person.entity, [pose.x, floor, pose.z], true);
            continue;
          }
          if (pose.health <= 0) {
            const fall = Math.min(1, (KNOCKDOWN_SECONDS - pose.down) / 0.24);
            setTiltedPose(transformManager, person.entity, pose.x, floor + 0.14 * fall, pose.z, pose.yaw,
              -fall * 1.48, fall * 0.22);
            continue;
          }
          if (pose.recoil > 0) setTiltedPose(transformManager, person.entity, pose.x, floor, pose.z, pose.yaw, -pose.recoil * 1.25);
          else setPose(transformManager, person.entity, pose.x, floor, pose.z, pose.yaw);
        }
      } finally {
        transformManager.commitLocalTransformTransaction();
      }
      for (let slot = 0; slot < characterSet.people.length; slot += 1) {
        const index = previous.peopleSlots[slot];
        if (index < 0) continue;
        const person = characterSet.people[slot];
        const pose = people[index];
        const talking = !pose.moving && !pose.defend && !pose.recoil && pose.speaker && person.talk >= 0;
        const clip = talking ? person.talk : !pose.moving ? pose.defend > 0 && person.aim >= 0 ? person.aim : person.idle : pose.running ? person.run : person.walk;
        if (pose.windup > 0 && person.punch >= 0) {
          animate(person, person.punch, (1 - pose.windup / COUNTER_LENGTH) * person.punchDuration);
        } else animate(person, clip, pose.health <= 0 ? 0.3 : previous.time * (pose.running ? 0.95 : pose.moving ? 0.78 : 1) + 0.27 * index);
      }
    }
    const freeLook = world.walking;
    previous.targetLens += ((world.boosting ? 32 : 28) - previous.targetLens) * (1 - Math.exp(-5 * dt));
    if (Math.abs(previous.targetLens - previous.lens) > 0.15) {
      previous.lens = previous.targetLens;
      camera.setLensProjection(previous.lens, aspect, 0.36, 620);
    }
    const followYaw = freeLook ? world.walkingYaw + orbitAngle : carYaw;
    const lockStarted = !freeLook && !previous.cameraLocked;
    previous.cameraLocked = !freeLook;
    previous.cameraYaw = lockStarted ? followYaw : interpolateAngle(previous.cameraYaw, followYaw, 1 - Math.exp(-8 * dt));
    const targetPitch = freeLook ? insideMall ? Math.max(-0.47, Math.min(0.50, pitch.value)) : pitch.value : 0;
    previous.cameraPitch = lockStarted ? 0 : previous.cameraPitch + (targetPitch - previous.cameraPitch) * (1 - Math.exp(-12 * dt));
    const backX = -Math.sin(previous.cameraYaw);
    const backZ = -Math.cos(previous.cameraYaw);
    const grounded = world.swimming ? city.water.surface : world.walking ? heroFloor : carFloor;
    const armed = drawnWeapon !== 'fists';
    const radius = world.walking ? (insideMall ? 3.35 : armed ? 4.05 : 5.2) + sprintBlend * 0.55 :
      7.2 + Math.min(2.4, Math.abs(world.speed) * 0.041);
    const neutralElevation = armed ? 0.19 : world.walking ? 0.37 : 0.43;
    const elevation = Math.max(-0.11, Math.min(1.31, neutralElevation - previous.cameraPitch));
    const distance = radius * Math.cos(elevation);
    const aimHeight = grounded + (world.walking ? 1.22 : 0.95);
    const height = Math.max(grounded + 0.42, aimHeight + radius * Math.sin(elevation)) - aimHeight;
    let clearance = 1;
    for (let step = 1; step <= 5; step += 1) {
      const fraction = step / 5;
      if (!cameraClearance(focusX + backX * distance * fraction, aimHeight + height * fraction, focusZ + backZ * distance * fraction)) {
        clearance = Math.max(0.20, (step - 1) / 5);
        break;
      }
    }
    const blend = restarting || lockStarted || clearance < 1 ? 1 : 1 - Math.exp(-10 * dt);
    const shoulder = armed ? 0.53 * clearance : 0;
    const cameraX = focusX + backX * distance * clearance + backZ * shoulder;
    const unclampedCameraY = aimHeight + height * clearance;
    const cameraY = insideMall ? Math.min(6.38, unclampedCameraY) : unclampedCameraY;
    const cameraZ = focusZ + backZ * distance * clearance - backX * shoulder;
    previous.cameraX += (cameraX - previous.cameraX) * blend;
    previous.cameraY += (cameraY - previous.cameraY) * blend;
    previous.cameraZ += (cameraZ - previous.cameraZ) * blend;
    const lookAhead = armed ? 7.5 : Math.min(0.8, distance * 0.12);
    const lookUp = armed ? previous.cameraPitch * 7.5 : Math.max(0, previous.cameraPitch - 0.50) * 3.6;
    camera.lookAt(
      [previous.cameraX, previous.cameraY, previous.cameraZ],
      [focusX - backX * lookAhead, aimHeight + lookUp, focusZ - backZ * lookAhead],
      VERTICAL,
    );

    previous.hudTime += dt;
    const canInteract = !world.walking || previous.door !== -1;
    const nearbyTraffic = previous.door >= 0 ? traffic[previous.door] : null;
    const drivenCar = world.trafficSeat >= 0 ? traffic[world.trafficSeat] : null;
    const parkedVehicle = previous.door === -3 ? world.trafficReturn : null;
    const vehicleLabel = nearbyTraffic?.name ?? (drivenCar && previous.door !== -3 ? drivenCar.name :
      VEHICLES[parkedVehicle?.vehicle ?? world.vehicle].name);
    const availableHarborAction = harborAction(world);
    if (previous.hudTime >= 0.18 || switching || restarting || dispatching || trainerReleased || world.checkpoint !== lastCheckpoint || world.mission !== lastMission
      || wasHurt !== (previous.hurtTime > 0)
      || world.walking !== wasWalking || world.exitRequested !== wasExiting
      || hadPace !== (world.heroPace > 0.10) || oldDoor !== previous.door || wasBoosting !== world.boosting
      || wasSwimming !== world.swimming || previous.streetSoundId !== oldSoundId ||
      harborBefore !== world.harborStage || previousHarborAction !== availableHarborAction || wasInsideMall !== insideMall) {
      previous.hudTime = 0;
      publish({
        walking: world.walking,
        canInteract,
        vehicleLabel,
        exitRequested: world.exitRequested,
        exitBlocked: world.exitBlocked,
        x: focusX,
        z: focusZ,
        yaw: world.walking ? heroYaw : carYaw,
        carX,
        carZ,
        pace: world.heroPace,
        steps: world.steps,
        speed: world.speed,
        nitro: world.nitro,
        nitroSeconds: Math.ceil(world.boostTicks * SIMULATION_STEP),
        boosting: world.boosting,
        swimming: world.swimming,
        hit: previous.hitTime > 0,
        knockdown: previous.knockdownTime > 0,
        streetSound: previous.streetSound,
        streetSoundId: previous.streetSoundId,
        attempt: world.attempt,
        mission: world.mission,
        checkpoint: world.checkpoint,
        remaining: world.remaining,
        missionId: world.missionId,
        jobSerial: previous.serial,
        objectiveAction: Boolean(objective && objective.kind === 'interact' && canAdvanceJob(world)),
        nearbyMission: previous.nearbyMission,
        vehicle: world.vehicle,
        altitude: world.altitude,
        dispatchSerial: previous.dispatchSerial,
        dispatchSucceeded: previous.dispatchSucceeded,
        carYaw: world.carYaw,
        personalVehicle: !world.loanerReturn && world.trafficSeat < 0,
        personalParking: world.trafficReturn ? {x: world.trafficReturn.x, z: world.trafficReturn.z} : null,
        bikeCharge: world.bikeCharge,
        bikeSteering: world.steering,
        health: Math.ceil(previous.health),
        hurt: previous.hurtTime > 0,
        recovered: previous.recovered,
        activity: galleriaActivity(world),
        harborStage: world.harborStage,
        harborAction: availableHarborAction,
        insideMall,
        upperFloor,
      });
    }
  }, [bikeParts, scooterEntity, cityAsset, characterSet, vehicleEntities, fleetRigs, flames, markerEntity, trafficEntities, helicopterParts, traceEntity, flashEntity, ringEntity, rippleEntity, gunEntity, wheels,
    props.initialLocation, props.allowSavedVehicle, drawState, simulation, peopleState, trafficState, view, camera, paused, streetAction, equippedWeapon, harborInteraction, performanceMode,
    jobCommand, vehicleCommand, availableJobs, interaction, stick, orbit, pitch, autoRun, throttle, brake, steerLeft, steerRight,
    climb, nitroRequest, descend, trigger, engineLevel, transformManager, publish]);

  return (
    <FilamentView style={styles.view} enableTransparentRendering={false} renderCallback={renderFrame}>
      <Skybox colorInHex={skyColor} />
      <EnvironmentalLight key={dayPhase} source={IBL_SOURCE} intensity={environmentIntensity} />
      <Light type="directional" colorKelvin={dayPhase === 0 ? 4200 : dayPhase === 1 ? 5400 : 7500}
        intensity={sunIntensity} direction={dayPhase === 0 ? [-0.8, -0.35, -0.45] : [-0.55, -0.70, -0.45]} />
    </FilamentView>
  );
}

export default function CityScene(props: SceneProps) {
  return (
    <FilamentScene shadowing={false} postProcessing
      dynamicResolutionOptions={props.performanceMode ? PERFORMANCE_RESOLUTION : SCENE_RESOLUTION} antiAliasing="FXAA">
      <SceneContent {...props} />
    </FilamentScene>
  );
}

const styles = StyleSheet.create({
  view: {flex: 1},
});

````

## src/Screens/games/OpenCityGame.tsx

````tsx
import React, {memo, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AppState,
  BackHandler,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useFocusEffect, useIsFocused, useNavigation} from '@react-navigation/native';
import {Gesture, GestureDetector, GestureHandlerRootView} from 'react-native-gesture-handler';
import Animated, {useAnimatedStyle, useSharedValue as useUIValue, type SharedValue} from 'react-native-reanimated';
import {useSharedValue} from 'react-native-worklets-core';
import DeviceInfo from 'react-native-device-info';
import Orientation from 'react-native-orientation-locker';
import Ionicons from 'react-native-vector-icons/Ionicons';
import LinearGradient from 'react-native-linear-gradient';
import CityScene, {type GameHud, type JobCommand, type VehicleCommand} from '../../Games/OpenCity/CityScene';
import GameControls from '../../Games/OpenCity/GameControls';
import {BikeGarage, BikeHud} from '../../Games/OpenCity/BikeHud';
import {isBike} from '../../Games/OpenCity/bikes';
import CityLoading from '../../Games/OpenCity/CityLoading';
import ArcadeCabinet from '../../Games/OpenCity/ArcadeCabinet';
import {FullCityMap, Minimap, type MapViewport} from '../../Games/OpenCity/CityMap';
import {findStreetRoute, harborWaypoint, type Waypoint} from '../../Games/OpenCity/navigation';
import {useGameAudio, type AudioCue, type CueEvent} from '../../Games/OpenCity/audio';
import city from '../../Games/OpenCity/waterfront.json';
import {AIR_PADS, CAMPAIGN, DEPOT, MISSION_IDS, VEHICLES, VEHICLE_IDS, missionUnlocked,
  type MissionId, type VehicleId} from '../../Games/OpenCity/campaign';
import {rewardDay, useCoinReward} from '../../Games/OpenCity/rewarded';
import {
  AD_COINS,
  AD_DAILY_LIMIT,
  creditRewardedAd,
  finishJob,
  initialProgress,
  purchaseVehicle,
  readProgress,
  readLocation,
  saveLocation,
  recordHarborProgress,
  saveProgress,
  type Progress,
} from '../../Games/OpenCity/progress';
import {WEAPONS, weaponInfo, type StreetAction, type Weapon} from '../../Games/OpenCity/streetLife';

const GameScene = memo(CityScene);
const MINT = '#8ce9e3';
const INK = '#221425';
const WHITE = '#fff5fb';
const PINK = '#ff9ecb';
const WEAPON_ICON = {fists: 'hand-left', gun: 'locate'};
const PAD_NAMES = ['Harbor helipad', 'Hillview helipad', 'Lighthouse helipad'];
const FLEET_DEPOT: Waypoint = {...DEPOT, id: 'depot', name: 'West Depot', icon: 'car-sport-outline'};
const BOAT_DEPOT: Waypoint = {x: 81, z: 55, id: 'dock', name: 'Ferry docks', icon: 'boat-outline'};

type Overlay = 'pause' | 'result' | 'map' | 'briefing' | 'wallet' | 'fleet' | 'arcade' | null;
type Result = {id: MissionId; attempt: number; checkpoint: number; completed: boolean; time: number; paid: boolean; coins: number};

function Action({title, icon, onPress, secondary = false}: {
  title: string;
  icon: string;
  onPress: () => void;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({pressed}) => [
        styles.action,
        secondary && styles.secondary,
        pressed && styles.dimmed,
      ]}>
      <Ionicons name={icon} size={18} color={secondary ? PINK : INK} />
      <Text style={[styles.actionText, secondary && styles.secondaryText]}>{title}</Text>
    </Pressable>
  );
}

function HudButton({icon, label, onPress, marked = false, caption, primary = false}: {
  icon: string;
  label: string;
  onPress: () => void;
  marked?: boolean;
  caption?: string;
  primary?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({pressed}) => [styles.iconButton, caption && styles.captionButton, marked && styles.selectedControl,
        primary && styles.primaryControl,
        pressed && styles.dimmed]}>
      <Ionicons name={icon} size={22} color={marked ? INK : WHITE} />
      {caption && <Text style={[styles.buttonCaption, marked && styles.darkCaption]}>{caption}</Text>}
    </Pressable>
  );
}

function RifleTrigger({trigger, orbit, pitch, tap}: {trigger: SharedValue<{held: boolean; id: number}>; orbit: SharedValue<number>; pitch: SharedValue<number>; tap: () => void}) {
  const gesture = useMemo(() => Gesture.Pan().minDistance(0).maxPointers(1).shouldCancelWhenOutside(false)
    .onBegin(() => {trigger.value = {held: true, id: trigger.value.id + 1};})
    .onChange(({changeX, changeY}) => {
      const angle = orbit.value - changeX * 0.008;
      orbit.value = Math.atan2(Math.sin(angle), Math.cos(angle));
      pitch.value = Math.max(-1.03, Math.min(0.96, pitch.value - changeY * 0.009));
    })
    .onFinalize(() => {trigger.value = {held: false, id: trigger.value.id};}), [trigger, orbit, pitch]);
  const pressed = useAnimatedStyle(() => ({opacity: trigger.value.held ? 0.72 : 1}), [trigger]);
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View accessible accessibilityRole="button" accessibilityLabel="Fire AK rifle. Hold for automatic fire."
        accessibilityActions={[{name: 'activate'}]} onAccessibilityAction={tap}
        style={[styles.iconButton, styles.captionButton, styles.selectedControl, styles.primaryControl, pressed]}>
        <Ionicons name="locate" size={28} color={INK} />
        <Text style={[styles.buttonCaption, styles.darkCaption]}>Fire</Text>
      </Animated.View>
    </GestureDetector>
  );
}

function JumpButton({climb}: {climb: SharedValue<number>}) {
  const gesture = useMemo(() => Gesture.Pan().minDistance(0).shouldCancelWhenOutside(false)
    .onBegin(() => {climb.value = 1;})
    .onFinalize(() => {climb.value = 0;}), [climb]);
  return <GestureDetector gesture={gesture}><Animated.View accessible accessibilityRole="button"
    accessibilityLabel="Jump. Hold to fly with the jetpack" style={[styles.iconButton, styles.captionButton]}>
    <Ionicons name="arrow-up-outline" size={22} color={WHITE} /><Text style={styles.buttonCaption}>Jump</Text>
  </Animated.View></GestureDetector>;
}

function loadProgress() {
  try {
    return {progress: readProgress(), location: readLocation(), readable: true};
  } catch {
    return {progress: initialProgress, location: null, readable: false};
  }
}

export default function OpenCityGame() {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const [loaded] = useState(loadProgress);
  const [progress, setProgress] = useState(loaded.progress);
  const [saveError, setSaveError] = useState(!loaded.readable);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [hud, setHud] = useState<GameHud | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [loadFailed, setLoadFailed] = useState(false);
  const [assetsLoaded, setAssetsLoaded] = useState(0);
  const [introDone, setIntroDone] = useState(false);
  const [running, setRunning] = useState(false);
  const [weapon, setWeapon] = useState<Weapon>('fists');
  const [sceneKey, setSceneKey] = useState(0);
  const [cue, setCue] = useState<CueEvent | null>(null);
  const [waypoint, setWaypoint] = useState<Waypoint | null>(null);
  const [briefing, setBriefing] = useState<MissionId | null>(null);
  const [fleetChoice, setFleetChoice] = useState<VehicleId | null>(null);
  const [notice, setNotice] = useState('');
  const [pendingAd, setPendingAd] = useState<{day: string; id: string} | null>(null);
  const cueId = useRef(0);
  const progressRef = useRef(loaded.progress);
  const lastHud = useRef<GameHud | null>(null);
  const lastLocationSave = useRef(0);
  const handledAttempt = useRef(0);
  const jobSerial = useRef(loaded.progress.activeJob ? 1 : 0);
  const vehicleSerial = useRef(0);
  const focusedRef = useRef(false);
  const overlayRef = useRef<Overlay>(null);
  const actionId = useRef(0);
  const mapView = useRef<MapViewport | null>(null);

  const paused = useSharedValue(false);
  const interaction = useSharedValue(0);
  const harborInteraction = useSharedValue(0);
  const jobCommand = useSharedValue<JobCommand>(loaded.progress.activeJob
    ? {...loaded.progress.activeJob, serial: 1, resume: true}
    : {serial: 0, id: null, attempt: 0, checkpoint: 0, remaining: 0});
  const vehicleCommand = useSharedValue<VehicleCommand>({serial: 0, vehicle: 'ferrari', pad: -1});
  const availableJobs = useSharedValue<MissionId[]>(MISSION_IDS.filter(id => missionUnlocked(id, loaded.progress.completed)));
  const engineLevel = useSharedValue(loaded.progress.engineLevel);
  const streetAction = useSharedValue<StreetAction>({id: 0, kind: 'jump', weapon: 'fists'});
  const equippedWeapon = useSharedValue<Weapon>('fists');
  const joystick = useUIValue({x: 0, y: 0});
  const gas = useUIValue(0);
  const brake = useUIValue(0);
  const steerLeft = useUIValue(0);
  const steerRight = useUIValue(0);
  const climb = useUIValue(0);
  const nitroRequest = useUIValue(0);
  const activateNitro = useCallback(() => {nitroRequest.value += 1;}, [nitroRequest]);
  const descend = useUIValue(0);
  const trigger = useUIValue({held: false, id: 0});
  const orbit = useUIValue(0);
  const pitch = useUIValue(0);
  const autoRun = useUIValue(false);
  const finishIntro = useCallback(() => setIntroDone(true), []);
  const emitCue = useCallback((type: AudioCue) => {
    cueId.current += 1;
    setCue({type, id: cueId.current});
  }, []);
  const rememberMapView = useCallback((viewport: MapViewport) => {mapView.current = viewport;}, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4200);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    availableJobs.value = MISSION_IDS.filter(id => missionUnlocked(id, progress.completed));
  }, [availableJobs, progress.completed]);

  const clearControls = useCallback(() => {
    joystick.value = {x: 0, y: 0};
    gas.value = 0;
    brake.value = 0;
    steerLeft.value = 0;
    steerRight.value = 0;
    climb.value = 0;
    descend.value = 0;
    trigger.value = {held: false, id: trigger.value.id};
    autoRun.value = false;
    setRunning(false);
  }, [joystick, gas, brake, steerLeft, steerRight, climb, descend, trigger, autoRun]);

  const persistLocation = useCallback((snapshot: GameHud | null) => {
    if (!loaded.readable || !snapshot) return;
    const drivingOwned = !snapshot.walking && snapshot.personalVehicle && progressRef.current.owned.includes(snapshot.vehicle);
    // Mission loaners can be restored while their mission is active.
    const drivingLoaner = !snapshot.walking && snapshot.mission === 'running' &&
      snapshot.missionId !== null && CAMPAIGN[snapshot.missionId].loaner === snapshot.vehicle;
    try {
      saveLocation({x: snapshot.x, z: snapshot.z, yaw: snapshot.yaw, walking: !drivingOwned && !drivingLoaner,
        vehicle: snapshot.vehicle, altitude: drivingOwned || drivingLoaner ? snapshot.altitude : 0});
      lastLocationSave.current = Date.now();
    } catch { setSaveError(true); }
  }, [loaded.readable]);
  const stopAutoRun = useCallback(() => setRunning(false), []);

  const showOverlay = useCallback((next: Overlay) => {
    overlayRef.current = next;
    paused.value = next !== null || AppState.currentState !== 'active';
    clearControls();
    setOverlay(next);
  }, [paused, clearControls]);

  useFocusEffect(useCallback(() => {
    focusedRef.current = true;
    paused.value = overlayRef.current !== null || AppState.currentState !== 'active';
    Orientation.lockToLandscape();
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!lastHud.current) {
        navigation.goBack();
        return true;
      }
      switch (overlayRef.current) {
        case 'pause':
        case 'map':
        case 'briefing':
        case 'arcade':
          showOverlay(null);
          break;
        case 'wallet':
        case 'fleet':
          showOverlay('pause');
          break;
        case 'result':
          break;
        default:
          showOverlay('pause');
      }
      return true;
    });
    return () => {
      persistLocation(lastHud.current);
      focusedRef.current = false;
      paused.value = true;
      clearControls();
      subscription.remove();
      if (DeviceInfo.isTablet()) {
        Orientation.unlockAllOrientations();
      } else {
        Orientation.lockToPortrait();
      }
    };
  }, [paused, clearControls, showOverlay, navigation, persistLocation]));

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      const foreground = state === 'active';
      setActive(foreground);
      paused.value = !foreground || !focusedRef.current || overlayRef.current !== null;
      if (!foreground) {
        persistLocation(lastHud.current);
        clearControls();
      }
    });
    return () => sub.remove();
  }, [paused, clearControls, persistLocation]);

  const loadedScene = hud !== null;
  useEffect(() => {
    if (loadedScene || !active || !focused) {
      return;
    }
    const timer = setTimeout(() => setLoadFailed(true), 25_000);
    return () => clearTimeout(timer);
  }, [active, focused, loadedScene, sceneKey]);

  const commit = useCallback((next: Progress) => {
    if (!loaded.readable) {
      return false;
    }
    try {
      saveProgress(next);
      progressRef.current = next;
      engineLevel.value = next.engineLevel;
      setProgress(next);
      setSaveError(false);
      return true;
    } catch {
      setSaveError(true);
      return false;
    }
  }, [loaded.readable, engineLevel]);

  const grantAd = useCallback((day: string, id: string) => {
    const current = progressRef.current;
    const next = creditRewardedAd(current, day, id);
    if (next !== current) {
      if (commit(next)) {
        setPendingAd(null);
        setNotice('+' + AD_COINS + ' coins added');
      } else setPendingAd({day, id});
    }
  }, [commit]);
  const recordArcade = useCallback((score: number) => {
    const current = progressRef.current;
    if (score > current.arcadeBest) commit({...current, arcadeBest: score});
  }, [commit]);
  const adsUsed = progress.adDay === rewardDay() ? progress.adCount : 0;
  const ad = useCoinReward(overlay === 'wallet' && adsUsed < AD_DAILY_LIMIT && !pendingAd, grantAd);

  const onHud = useCallback((next: GameHud) => {
    if (!focusedRef.current) {
      return;
    }
    const previous = lastHud.current;
    lastHud.current = next;
    if (introDone && Date.now() - lastLocationSave.current >= 2000) persistLocation(next);
    if (!previous || previous.walking !== next.walking || previous.canInteract !== next.canInteract
      || previous.exitRequested !== next.exitRequested || previous.exitBlocked !== next.exitBlocked
      || previous.attempt !== next.attempt || previous.mission !== next.mission
      || previous.checkpoint !== next.checkpoint || Math.ceil(previous.remaining) !== Math.ceil(next.remaining)
      || previous.x !== next.x || previous.z !== next.z || previous.carX !== next.carX || previous.carZ !== next.carZ
      || previous.yaw !== next.yaw || previous.speed !== next.speed || previous.pace !== next.pace
      || previous.steps !== next.steps || previous.nitro !== next.nitro || previous.boosting !== next.boosting
      || previous.nitroSeconds !== next.nitroSeconds
      || previous.swimming !== next.swimming || previous.hit !== next.hit || previous.knockdown !== next.knockdown
      || previous.streetSoundId !== next.streetSoundId || previous.harborStage !== next.harborStage
      || previous.harborAction !== next.harborAction || previous.insideMall !== next.insideMall || previous.upperFloor !== next.upperFloor
      || previous.nearbyMission !== next.nearbyMission || previous.objectiveAction !== next.objectiveAction
      || previous.missionId !== next.missionId || previous.vehicle !== next.vehicle || previous.vehicleLabel !== next.vehicleLabel
      || previous.personalParking?.x !== next.personalParking?.x || previous.personalParking?.z !== next.personalParking?.z
      || previous.health !== next.health || previous.hurt !== next.hurt || previous.activity !== next.activity
      || previous.bikeCharge !== next.bikeCharge || previous.bikeSteering !== next.bikeSteering
      || previous.altitude !== next.altitude) {
      setHud(next);
    }
    if (previous && previous.walking !== next.walking && previous.attempt === next.attempt) {
      emitCue('door');
      if (!next.walking && next.vehicleLabel === 'Flight Trainer') setNotice('Hold Rise to lift off. Use Go to fly forward.');
    }
    if (previous && next.streetSoundId !== previous.streetSoundId) emitCue(next.streetSound);
    if (previous && next.recovered !== previous.recovered) {
      clearControls();
      setNotice('Recovered at Marina Dispatch');
    }
    if (next.insideMall && !previous?.insideMall) {
      setWaypoint(current => current?.id === 'galleria' || current?.id === 'parking' ? null : current);
    }
    if (next.dispatchSerial && next.dispatchSerial === vehicleSerial.current && next.dispatchSerial !== previous?.dispatchSerial) {
      if (next.dispatchSucceeded) {
        const pickup = {vehicle: next.vehicle, x: next.carX, z: next.carZ, yaw: next.carYaw};
        commit({...progressRef.current, pickup});
        const atWater = VEHICLES[next.vehicle].mode === 'boat';
        setWaypoint({...pickup, x: atWater ? (pickup.x < 100 ? 83 : 114) : pickup.x,
          id: 'delivery-vehicle', name: VEHICLES[next.vehicle].name + (atWater ? ' boarding' : ''), icon: 'car-outline'});
        setNotice(VEHICLES[next.vehicle].name + ' is ready for pickup');
      } else setNotice('No clear pickup point. Move to an open area or try another pad.');
    }
    if (!next.walking && previous?.walking) setWaypoint(current => current?.id === 'delivery-vehicle' ? null : current);
    if (next.swimming && !previous?.swimming) clearControls();
    const latest = progressRef.current;
    let updated = latest;
    const activeJob = latest.activeJob;
    const checkpointChanged = next.checkpoint !== previous?.checkpoint;
    if (activeJob && next.jobSerial === jobSerial.current && next.jobSerial !== previous?.jobSerial &&
      next.attempt !== activeJob.attempt) {
      const harborStage = activeJob.id === 'handoff' && latest.completed.includes('handoff') ? 'complete' : latest.harborStage;
      commit({...latest, activeJob: null, harborStage});
      setNotice('Move into the mission ring and try again.');
      return;
    }
    if (next.walking && previous?.walking === false && next.personalVehicle && previous.personalVehicle &&
      next.mission === 'ready' && latest.owned.includes(next.vehicle)) {
      updated = {...updated, pickup: {vehicle: next.vehicle, x: next.carX, z: next.carZ, yaw: next.carYaw}};
    }
    if (next.harborStage !== previous?.harborStage && (next.harborStage !== 'complete' || next.missionId !== 'handoff')) {
      const advanced = recordHarborProgress(updated, next.harborStage);
      if (previous && advanced !== updated) emitCue(next.harborStage === 'complete' ? 'result' : 'checkpoint');
      updated = advanced;
    }
    if (activeJob && next.attempt === activeJob.attempt && next.mission === 'running' && checkpointChanged) {
      updated = {...updated, activeJob: {...activeJob, checkpoint: next.checkpoint, remaining: next.remaining}};
      if (next.checkpoint > activeJob.checkpoint) emitCue('checkpoint');
    }
    if (next.missionId && (next.mission === 'delivered' || next.mission === 'expired') && next.attempt > handledAttempt.current) {
      handledAttempt.current = next.attempt;
      const id = next.missionId;
      const time = Math.max(0.1, Math.round((CAMPAIGN[id].seconds - next.remaining) * 10) / 10);
      const completed = next.mission === 'delivered';
      updated = completed ? finishJob(updated, id, next.attempt, time) : {...updated, activeJob: null};
      const paid = commit(updated) && completed;
      setResult({id, attempt: next.attempt, checkpoint: next.checkpoint, time, completed, paid, coins: updated.cash - latest.cash});
      if (completed) emitCue('result');
      showOverlay('result');
    } else if (updated !== latest) commit(updated);
  }, [commit, showOverlay, emitCue, clearControls, introDone, persistLocation]);

  function recenterCamera() {
    orbit.value = 0;
    pitch.value = 0;
  }

  function toggleRun() {
    const next = !running;
    autoRun.value = next;
    setRunning(next);
  }

  function sendStreetAction(kind: StreetAction['kind']) {
    actionId.current += 1;
    streetAction.value = {kind, id: actionId.current, weapon: equippedWeapon.value};
  }

  function equipWeapon(next: Weapon) {
    trigger.value = {held: false, id: trigger.value.id};
    equippedWeapon.value = next;
    setWeapon(next);
  }

  function beginJob(id: MissionId, checkpoint?: number) {
    const latest = progressRef.current;
    if (!missionUnlocked(id, latest.completed) || (checkpoint === undefined && lastHud.current?.nearbyMission !== id)) return;
    const attempt = Math.max(Date.now(), handledAttempt.current + 1, latest.lastSuccessfulAttempt + 1);
    const activeJob = {id, attempt, checkpoint: checkpoint ?? 0, remaining: CAMPAIGN[id].seconds};
    const harborStage = id === 'handoff' ? 'pickup' : latest.harborStage;
    if (!commit({...latest, activeJob, harborStage})) return;
    recenterCamera();
    jobCommand.value = {...activeJob, serial: ++jobSerial.current, resume: checkpoint !== undefined};
    setWaypoint(null);
    setResult(null);
    showOverlay(null);
  }

  function leaveJob(nextOverlay: Overlay = null) {
    const latest = progressRef.current;
    const harborStage = latest.activeJob?.id === 'handoff'
      ? latest.completed.includes('handoff') ? 'complete' : 'pickup'
      : latest.harborStage;
    if (latest.activeJob) {
      if (!commit({...latest, activeJob: null, harborStage})) return;
    }
    jobCommand.value = {id: null, serial: ++jobSerial.current, attempt: 0, checkpoint: 0, remaining: 0, harborStage};
    setResult(null);
    setWaypoint(null);
    showOverlay(nextOverlay);
  }

  function enterOrExit() {
    clearControls();
    recenterCamera();
    interaction.value += 1;
  }

  function retrySave() {
    if (result?.completed && commit(finishJob(progressRef.current, result.id, result.attempt, result.time))) {
      setResult({...result, paid: true});
    }
  }

  function callVehicle(id: VehicleId, pad = -1) {
    const current = lastHud.current;
    if (!progressRef.current.owned.includes(id) || current?.walking !== true || current.swimming ||
      current.mission === 'running' || progressRef.current.activeJob) return;
    vehicleCommand.value = {serial: ++vehicleSerial.current, vehicle: id, pad};
    setFleetChoice(null);
    showOverlay(null);
  }

  function buyVehicle(id: VehicleId) {
    const latest = progressRef.current;
    const next = purchaseVehicle(latest, id);
    if (next !== latest && commit(next)) setNotice(VEHICLES[id].name + ' added to your fleet');
  }

  useGameAudio({
    driving: hud?.walking === false,
    vehicleMode: VEHICLES[hud?.vehicle ?? 'ferrari'].mode,
    boosting: hud?.boosting === true,
    speed: Math.round((hud?.speed ?? 0) * 2) / 2,
    pace: hud?.swimming ? 0 : Math.round((hud?.pace ?? 0) * 8) / 8,
    steps: hud?.steps ?? 0,
    paused: !introDone || overlay !== null || !active || !focused,
    muted: progress.muted,
    indoors: hud?.insideMall === true,
  }, cue);

  const steering = hud?.walking === false;
  const isDelivering = hud?.mission === 'running';
  const currentMission = hud?.missionId ? CAMPAIGN[hud.missionId] : null;
  const currentVehicle = VEHICLES[hud?.vehicle ?? 'ferrari'];
  const briefingMission = briefing && CAMPAIGN[briefing];
  const canCall = hud?.walking === true && !hud.swimming && !isDelivering && !progress.activeJob;
  const showHud = hud && introDone && !overlay;
  const kmh = Math.round(Math.abs(hud?.speed ?? 0) * 3.6);
  const harborStage = hud?.harborStage ?? loaded.progress.harborStage;
  const walking = hud?.walking !== false;
  const inside = hud?.insideMall === true;
  const objective = currentMission?.objectives[hud?.checkpoint ?? 0];
  const missionPins = useMemo(() => MISSION_IDS.map(id => {
    const job = CAMPAIGN[id];
    return {...job.start, id, name: job.name, icon: job.icon, reward: job.reward,
      locked: !missionUnlocked(id, progress.completed), completed: progress.completed.includes(id),
      record: progress.records[id], medal: progress.medals.includes(id)};
  }), [progress.completed, progress.records, progress.medals]);
  const destination = useMemo(() => {
    if (waypoint) return waypoint;
    if (isDelivering && objective) return {...objective, id: 'checkpoint', name: objective.label, icon: 'flag-outline'};
    return harborWaypoint(harborStage, walking, inside);
  }, [objective, harborStage, inside, isDelivering, walking, waypoint]);
  const routePrecision = inside ? 2 : 9;
  const routeX = Math.round((hud?.x ?? city.spawn.x) / routePrecision);
  const routeZ = Math.round((hud?.z ?? city.spawn.z) / routePrecision);
  const directRoute = (isDelivering && (objective?.mode === 'air' || objective?.mode === 'boat')) ||
    (steering && currentVehicle.mode !== 'road');
  const route = useMemo(() => {
    if (!destination) return [];
    const origin = lastHud.current ?? {x: routeX * routePrecision, z: routeZ * routePrecision};
    if (directRoute) return [{x: origin.x, z: origin.z}, destination];
    return findStreetRoute(origin, destination, walking, inside);
  }, [destination, inside, directRoute, routeX, routeZ, routePrecision, walking]);
  const harborObjective = harborStage === 'pickup' ? 'Collect the parcel at Marina Dispatch' :
    harborStage === 'drive' ? (steering ? 'Park at Harbor Galleria' : 'Take the car to Harbor Galleria') :
      harborStage === 'handoff' ? (steering ? 'Exit at Galleria parking' : inside ? 'Deliver to the information desk' : 'Enter Harbor Galleria') : '';
  const activeObjective = isDelivering ? objective?.label ?? harborObjective :
    harborStage === 'drive' || harborStage === 'handoff' ? harborObjective : '';

  return (
    <GestureHandlerRootView style={styles.root}>
      {focused && <StatusBar hidden />}
      <GameScene
        key={`scene-${sceneKey}`}
        joystick={joystick}
        orbit={orbit}
        pitch={pitch}
        autoRun={autoRun}
        throttle={gas}
        brake={brake}
        steerLeft={steerLeft}
        steerRight={steerRight}
        climb={climb}
        nitroRequest={nitroRequest}
        descend={descend}
        trigger={trigger}
        paused={paused}
        interaction={interaction}
        jobCommand={jobCommand}
        vehicleCommand={vehicleCommand}
        availableJobs={availableJobs}
        initialPickup={loaded.progress.pickup}
        initialLocation={loaded.location}
        allowSavedVehicle={!!loaded.location && loaded.progress.owned.includes(loaded.location.vehicle)}
        engineLevel={engineLevel}
        streetAction={streetAction}
        equippedWeapon={equippedWeapon}
        harborInteraction={harborInteraction}
        resumeHarborStage={loaded.progress.harborStage}
        performanceMode={progress.graphics === 'performance'}
        onHud={onHud}
        onAssetsLoaded={setAssetsLoaded}
      />

      {showHud && (
        <>
          {hud.hurt && <View pointerEvents="none" style={styles.damageEdge} />}
          <GameControls joystick={joystick} autoRun={autoRun} stopAutoRun={stopAutoRun} orbit={orbit} pitch={pitch} throttle={gas}
            brake={brake} steerLeft={steerLeft} steerRight={steerRight} climb={climb} activateNitro={activateNitro}
            nitroSeconds={hud.nitroSeconds} nitro={hud.nitro} nitroReady={hud.nitro === 1 && hud.nitroSeconds === 0 && !hud.exitRequested}
            descend={descend} vehicleMode={currentVehicle.mode} walking={hud.walking} />
          <View style={styles.hud} pointerEvents="box-none">
            <View style={styles.instrumentColumn} pointerEvents="box-none">
              {hud.walking && <View style={styles.vitals} accessibilityLabel={'Health ' + hud.health}>
                <Ionicons name="heart" size={15} color={hud.health <= 28 ? '#ffc0ad' : MINT} />
                <View style={styles.healthTrack}>
                  <View style={[styles.healthFill, {width: `${hud.health / 2}%`}, hud.health <= 28 && styles.healthLow]} />
                </View>
                <Text style={styles.healthNumber}>{hud.health}</Text>
              </View>}
              {activeObjective !== '' && (
                <View style={styles.instrument}>
                  <Ionicons name="flag" color={MINT} size={15} />
                  <Text style={styles.instrumentText}>{activeObjective}
                    {isDelivering && !!currentMission?.seconds ? '  /  ' + Math.ceil(hud.remaining) + 's' : ''}</Text>
                </View>
              )}
              {isDelivering && <HudButton icon="close-circle-outline" label="Cancel mission" caption="Cancel" onPress={() => leaveJob()} />}
              {!!notice && <Text style={styles.instrumentText}>{notice}</Text>}
              {steering && hud && isBike(hud.vehicle) && <BikeHud id={hud.vehicle} speed={hud.speed}
                steering={hud.bikeSteering} charge={hud.bikeCharge} />}
              {steering && !isBike(hud.vehicle) && (
                <Pressable style={styles.speedometer} accessibilityRole={currentVehicle.mode === 'road' ? 'button' : undefined}
                  accessibilityLabel={currentVehicle.mode === 'road' ? `${kmh} kilometers per hour. Sound horn` : `${kmh} kilometers per hour`}
                  onPress={currentVehicle.mode === 'road' ? () => emitCue('horn') : undefined}>
                  <Text style={styles.speed}>{kmh}<Text style={styles.speedUnits}> km/h</Text></Text>
                  {currentVehicle.mode === 'air' && <Text style={styles.instrumentText}>{Math.round(hud.altitude)} m altitude</Text>}
                </Pressable>
              )}
              {steering && hud.canInteract && <HudButton icon={hud.exitRequested ? 'close' : 'exit-outline'}
                label={hud.exitRequested ? 'Cancel exit' : 'Exit ' + hud.vehicleLabel}
                caption={hud.exitRequested ? 'Cancel' : 'Exit'} onPress={enterOrExit} />}
              {(hud.exitRequested || hud.exitBlocked) && (
                <Text style={styles.instrumentText}>{hud.exitRequested ? 'Stopping…' :
                  currentVehicle.mode === 'air' ? 'Land on a marked H pad to exit' : 'Move to a clear spot to exit'}</Text>
              )}
            </View>
            <View style={styles.mapColumn} pointerEvents="box-none">
              <HudButton icon="pause" label="Pause Open City" onPress={() => showOverlay('pause')} />
              <Minimap hud={hud} destination={destination} path={route} missions={missionPins} open={() => showOverlay('map')} />
            </View>
          </View>
          {hud.walking && !hud.swimming && !inside && (weapon !== 'fists' || hud.hit) && (
            <View pointerEvents="none" style={styles.reticle}>
              <Ionicons name={hud.hit ? 'close' : 'add'} size={20} color={hud.knockdown ? MINT : hud.hit ? PINK : WHITE} />
            </View>
          )}
          {hud.canInteract && !steering && (
            <View style={styles.vehicleAction} pointerEvents="box-none">
              <HudButton icon={steering ? hud.exitRequested ? 'close' : 'exit-outline' : 'enter-outline'}
                label={steering ? hud.exitRequested ? 'Cancel exit' : 'Exit ' + hud.vehicleLabel : 'Enter ' + hud.vehicleLabel}
                onPress={enterOrExit} marked={!steering}
                caption={!steering && hud.vehicleLabel === 'Flight Trainer' ? 'Board' : undefined} />
            </View>
          )}
          {(hud.harborAction !== 'none' || hud.objectiveAction) && (
            <View style={styles.harborAction} pointerEvents="box-none">
              <HudButton icon={hud.harborAction === 'pickup' ? 'cube-outline' : 'checkmark-circle-outline'}
                label={objective?.label ?? (hud.harborAction === 'pickup' ? 'Collect harbor parcel' : 'Complete harbor handoff')}
                caption={hud.objectiveAction ? 'Interact' : hud.harborAction === 'pickup' ? 'Collect parcel' : 'Hand over parcel'}
                onPress={() => {
                  setWaypoint(null);
                  harborInteraction.value += 1;
                }} marked />
            </View>
          )}
          {hud.nearbyMission && !isDelivering && hud.harborAction === 'none' && (
            <View style={styles.harborAction} pointerEvents="box-none">
              <HudButton icon={CAMPAIGN[hud.nearbyMission].icon} label={'Open briefing for ' + CAMPAIGN[hud.nearbyMission].name}
                caption="Mission" onPress={() => {setBriefing(hud.nearbyMission); showOverlay('briefing');}} marked />
            </View>
          )}
          {!!hud.activity && hud.harborAction === 'none' && !hud.objectiveAction && (
            <View style={styles.harborAction} pointerEvents="box-none">
              {hud.activity === 'arcade'
                ? <HudButton icon="game-controller-outline" label="Play Wave Arcade" caption="Play arcade"
                  onPress={() => showOverlay('arcade')} marked />
                : <HudButton icon="cafe-outline" label="Rest at Galleria Cafe" caption="Rest"
                  onPress={() => {sendStreetAction('rest'); setNotice('Rested at Galleria Cafe');}} marked />}
            </View>
          )}
          {hud.walking && !hud.swimming && (
            <>
              <View style={styles.runControl} pointerEvents="box-none">
                <HudButton icon={running ? 'stop' : 'walk'} caption={running ? 'Stop' : 'Run'}
                  label={running ? 'Stop continuous run' : 'Start continuous run'} onPress={toggleRun} marked={running} />
              </View>
              <View style={styles.streetControls} pointerEvents="box-none">
                {!inside && <View style={styles.loadout} accessibilityLabel="Weapons">
                  {WEAPONS.map(slot => (
                    <Pressable key={slot} accessibilityRole="button" accessibilityState={{selected: slot === weapon}}
                      accessibilityLabel={`Equip ${weaponInfo[slot].label}`} onPress={() => equipWeapon(slot)}
                      style={({pressed}) => [styles.slot, slot === weapon && styles.slotSelected, pressed && styles.dimmed]}>
                      <Ionicons name={WEAPON_ICON[slot]} size={14} color={slot === weapon ? MINT : WHITE} />
                      <Text style={[styles.slotText, slot === weapon && styles.slotTextSelected]}>{weaponInfo[slot].label}</Text>
                    </Pressable>
                  ))}
                </View>}
                <View style={styles.streetRow} pointerEvents="box-none">
                  <JumpButton climb={climb} />
                  {!inside && (weapon === 'gun' ? <RifleTrigger trigger={trigger} orbit={orbit} pitch={pitch} tap={() => sendStreetAction('attack')} /> :
                    <HudButton icon={WEAPON_ICON.fists} label="Punch" caption="Punch" onPress={() => sendStreetAction('attack')} marked primary />)}
                </View>
              </View>
            </>
          )}
        </>
      )}

      {!introDone && (
        <CityLoading key={`loading-${sceneKey}`} assets={assetsLoaded} ready={loadedScene} failed={loadFailed && !loadedScene}
          finish={finishIntro} back={() => navigation.goBack()} retry={() => {
            setLoadFailed(false);
            setAssetsLoaded(0);
            setSceneKey(key => key + 1);
          }} />
      )}

      {overlay === 'map' && hud && <FullCityMap hud={hud} destination={destination} path={route}
        missions={missionPins} close={() => showOverlay(null)} select={setWaypoint}
        clear={waypoint ? () => setWaypoint(null) : undefined}
        savedView={mapView.current} remember={rememberMapView} />}
      {overlay === 'arcade' && <View style={styles.shade}>
        <ArcadeCabinet best={progress.arcadeBest} record={recordArcade} close={() => showOverlay(null)} />
      </View>}
      {overlay && overlay !== 'map' && overlay !== 'arcade' && (
        <View style={styles.shade} accessibilityViewIsModal>
          <LinearGradient colors={['#30203c', '#17111f']} style={styles.panel}>
            <View style={styles.panelHeader}>
              <View style={styles.panelAccent} />
              <Text accessibilityRole="header" style={styles.panelTitle}>
                {overlay === 'pause' ? 'Paused' : overlay === 'wallet' ? 'Wallet' : overlay === 'fleet' ? 'Fleet' :
                  overlay === 'briefing' ? briefingMission?.name : result?.completed ? 'Mission complete' : 'Time expired'}
              </Text>
              {(overlay === 'fleet' || overlay === 'wallet') && <Text style={styles.balance}>{progress.cash} coins</Text>}
            </View>
            {overlay === 'pause' && (
              <>
                <Action icon="play" title="Resume" onPress={() => showOverlay(null)} />
                <View style={styles.panelActions}>
                  <Action icon="flag-outline" title="Mission map" onPress={() => showOverlay('map')} secondary />
                  <Action icon="wallet-outline" title={progress.cash + ' coins'} onPress={() => showOverlay('wallet')} secondary />
                  <Action icon="car-sport-outline" title="Fleet" onPress={() => {setFleetChoice(null); showOverlay('fleet');}} secondary />
                  <Action icon={progress.muted ? 'volume-mute' : 'volume-high'} title={progress.muted ? 'Sound off' : 'Sound on'}
                    onPress={() => commit({...progressRef.current, muted: !progress.muted})} secondary />
                  <Action icon="speedometer-outline" title={progress.graphics === 'performance' ? 'Performance' : 'Balanced'}
                    onPress={() => commit({...progressRef.current,
                      graphics: progress.graphics === 'performance' ? 'balanced' : 'performance'})} secondary />
                  {isDelivering && <Action icon="close-circle-outline" title="Abandon mission" onPress={() => leaveJob('pause')} secondary />}
                  <Action icon="exit-outline" title="Back to Games" onPress={() => navigation.goBack()} secondary />
                </View>
              </>
            )}
            {overlay === 'briefing' && briefing && briefingMission && (
              <>
                <Text style={styles.panelDetail}>{briefingMission.district}  /  {progress.completed.includes(briefing)
                  ? briefing === 'checkpoint' ? 35 : Math.round(briefingMission.reward / 4) : briefingMission.reward} coins
                  {briefingMission.seconds ? '  /  ' + briefingMission.seconds + 's' : ''}</Text>
                <Text style={styles.panelDetail}>{briefing === 'handoff' ? 'Take the dispatch parcel to the information desk at Harbor Galleria.' :
                  briefingMission.objectives.map(step => step.label).join(' • ')}</Text>
                {progress.medals.includes(briefing) && <Text style={styles.panelDetail}>Time medal earned</Text>}
                {briefingMission.loaner && <Text style={styles.panelDetail}>Mission vehicle supplied: {VEHICLES[briefingMission.loaner].name}</Text>}
                {briefingMission.loaner === 'helicopter' && <Text style={styles.panelDetail}>
                  Hold Rise to lift off. Steer with the left buttons, use Go to fly forward, then release Go and hold Down over a helipad.
                </Text>}
                <View style={styles.panelActions}>
                  <Action icon={briefingMission.icon} title="Start mission" onPress={() => beginJob(briefing)} />
                  <Action icon="arrow-back" title="Back" onPress={() => showOverlay(null)} secondary />
                </View>
              </>
            )}
            {overlay === 'result' && result && (
              <>
                <Text style={styles.panelDetail}>{CAMPAIGN[result.id].name}
                  {result.completed && result.paid ? '  /  +' + result.coins + ' coins' : ''}
                  {result.completed && CAMPAIGN[result.id].seconds ? '  /  ' + result.time.toFixed(1) + 's' : ''}</Text>
                {result.paid && progress.records[result.id] !== undefined && <Text style={styles.panelDetail}>
                  Best {progress.records[result.id]?.toFixed(1)}s{progress.medals.includes(result.id) ? '  /  Time medal earned' : ''}
                </Text>}
                <View style={styles.panelActions}>
                  {!result.completed && <Action icon="refresh" title="Retry checkpoint" onPress={() => beginJob(result.id, result.checkpoint)} />}
                  {result.completed && !result.paid
                    ? <Action icon="save-outline" title="Save reward" onPress={retrySave} />
                    : <Action icon="car-outline" title="Free roam" onPress={() => leaveJob()} />}
                  {(result.paid || !result.completed) && <Action icon="map-outline" title="Mission map" onPress={() => leaveJob('map')} secondary />}
                </View>
              </>
            )}
            {overlay === 'wallet' && (
              <>
                <Text style={styles.panelDetail}>Rewarded videos  /  {adsUsed} of {AD_DAILY_LIMIT} used today</Text>
                {pendingAd && <Action icon="save-outline" title="Save earned coins" onPress={() => grantAd(pendingAd.day, pendingAd.id)} />}
                {!pendingAd && adsUsed < AD_DAILY_LIMIT && (ad.status === 'ready' || ad.status === 'retry') &&
                  <Action icon="film-outline" title={ad.status === 'ready' ? 'Watch video for ' + AD_COINS + ' coins' : 'Load rewarded video'}
                    onPress={ad.watch} />}
                {adsUsed < AD_DAILY_LIMIT && (ad.status === 'unavailable' || ad.status === 'loading') &&
                  <Text style={styles.panelDetail}>{ad.status === 'loading' ? 'Loading rewarded video…' : 'Rewarded videos are unavailable.'}</Text>}
                <ScrollView style={styles.panelScroll}>
                  {progress.history.map(item => <View key={item.id} style={styles.fleetRow}>
                    <Text style={styles.panelDetail}>{item.description}</Text>
                    <Text style={styles.balance}>{item.coins > 0 ? '+' : ''}{item.coins}</Text>
                  </View>)}
                </ScrollView>
                <Action icon="arrow-back" title="Back" onPress={() => showOverlay('pause')} secondary />
              </>
            )}
            {overlay === 'fleet' && (
              <>
                {!canCall && <Text style={styles.panelDetail}>Call an owned vehicle while on foot in free roam.</Text>}
                {fleetChoice === 'helicopter' && canCall ? (
                  <View style={styles.panelActions}>
                    <Action icon="locate" title="Closest clear pad" onPress={() => callVehicle('helicopter')} />
                    {PAD_NAMES.map((name, index) => <Action key={name} icon="airplane-outline" title={name}
                      onPress={() => callVehicle('helicopter', index)} secondary />)}
                  </View>
                ) : (
                  <ScrollView style={styles.panelScroll}>
                    <BikeGarage owned={progress.owned} cash={progress.cash} canCall={canCall}
                      canBuy={!!hud && !hud.insideMall && Math.hypot(hud.x - DEPOT.x, hud.z - DEPOT.z) <= 12}
                      buy={buyVehicle} call={callVehicle} route={() => {
                        setWaypoint({...DEPOT, id: 'bike-depot', name: 'West Depot', icon: 'bicycle'});
                        showOverlay(null);
                      }} />
                    <Text style={styles.panelDetail}>Purchase bikes at West Depot. Call an owned bike in free roam.</Text>
                    {VEHICLE_IDS.filter(id => !isBike(id)).map(id => {
                      const vehicle = VEHICLES[id];
                      const owned = progress.owned.includes(id);
                      const locked = vehicle.unlock && !progress.completed.includes(vehicle.unlock);
                      const depot = vehicle.mode === 'air'
                        ? {...AIR_PADS[0], id: 'helipad', name: PAD_NAMES[0], icon: 'airplane-outline'}
                        : vehicle.mode === 'boat' ? BOAT_DEPOT : FLEET_DEPOT;
                      const atDepot = hud && !hud.insideMall && Math.hypot(hud.x - depot.x, hud.z - depot.z) <= 12;
                      const canAfford = progress.cash >= vehicle.price;
                      return (
                        <View key={id} style={styles.fleetRow}>
                          <View style={styles.fleetText}>
                            <Text style={styles.fleetName}>{vehicle.name}</Text>
                            <Text style={styles.panelDetail}>{owned ? 'Owned' : locked ? 'Complete ' + CAMPAIGN[vehicle.unlock!].name :
                              vehicle.price + ' coins  /  ' + depot.name}</Text>
                          </View>
                          {owned && canCall && <Action icon="navigate-outline" title={id === 'helicopter' ? 'Choose pad' : 'Call'}
                            onPress={() => id === 'helicopter' ? setFleetChoice(id) : callVehicle(id)} secondary />}
                          {!owned && !locked && (atDepot && canAfford
                            ? <Action icon="cart-outline" title="Buy" onPress={() => buyVehicle(id)} />
                            : !atDepot && <Action icon="location-outline" title="Route" onPress={() => {
                              setWaypoint(depot);
                              showOverlay(null);
                            }} secondary />)}
                        </View>
                      );
                    })}
                  </ScrollView>
                )}
                <Action icon="arrow-back" title="Back" onPress={() => fleetChoice ? setFleetChoice(null) : showOverlay('pause')} secondary />
              </>
            )}
            {!!notice && <Text style={styles.panelDetail}>{notice}</Text>}
            {saveError && <Text style={styles.error}>Local progress could not be saved.</Text>}
          </LinearGradient>
        </View>
      )}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: '#314658'},
  hud: {
    position: 'absolute',
    left: 14,
    right: 14,
    top: 9,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  instrumentColumn: {alignItems: 'flex-start', gap: 5},
  vitals: {flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 30, paddingHorizontal: 8,
    borderRadius: 7, backgroundColor: '#10272bde', borderWidth: 1, borderColor: '#79c6b864'},
  healthTrack: {width: 78, height: 5, borderRadius: 3, overflow: 'hidden', backgroundColor: '#eafff62c'},
  healthFill: {height: '100%', backgroundColor: '#8ce9c6'},
  healthLow: {backgroundColor: '#ff876d'},
  healthNumber: {minWidth: 25, color: '#d9f8ee', fontSize: 10, fontWeight: '900', fontVariant: ['tabular-nums']},
  damageEdge: {...StyleSheet.absoluteFillObject, borderWidth: 5, borderColor: '#f6756659', borderRadius: 19},
  instrument: {flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, paddingHorizontal: 8,
    backgroundColor: '#21172cbb', borderLeftWidth: 2, borderLeftColor: MINT},
  instrumentText: {color: WHITE, fontSize: 12, fontWeight: '700'},
  speedometer: {paddingHorizontal: 8, paddingBottom: 7, backgroundColor: '#21172cbb'},
  speed: {color: WHITE, fontSize: 26, fontWeight: '900', fontVariant: ['tabular-nums'], letterSpacing: -0.8},
  speedUnits: {fontSize: 10, fontWeight: '700', letterSpacing: 0},
  mapColumn: {flexDirection: 'row', alignItems: 'flex-start', gap: 6},
  iconButton: {minWidth: 46, minHeight: 46, borderRadius: 23, backgroundColor: '#112a32cc', borderColor: '#8cbdc47d',
    borderWidth: 1, alignItems: 'center', justifyContent: 'center'},
  captionButton: {minWidth: 58, minHeight: 51, gap: 2, paddingHorizontal: 9},
  primaryControl: {minWidth: 70, minHeight: 70, borderRadius: 35, borderWidth: 2},
  buttonCaption: {fontSize: 10, fontWeight: '800', color: WHITE, textTransform: 'uppercase'},
  darkCaption: {color: INK},
  selectedControl: {backgroundColor: '#99edcc', borderColor: '#d1fae4'},
  reticle: {position: 'absolute', left: '50%', top: '50%', marginLeft: -10, marginTop: -10, opacity: 0.86},
  vehicleAction: {position: 'absolute', bottom: 18, left: '50%', marginLeft: -23},
  harborAction: {position: 'absolute', alignSelf: 'center', bottom: 76},
  runControl: {position: 'absolute', left: 100, bottom: 111},
  streetControls: {position: 'absolute', right: 22, bottom: 14, alignItems: 'flex-end', gap: 7},
  streetRow: {flexDirection: 'row', gap: 9, alignItems: 'center'},
  loadout: {flexDirection: 'row', backgroundColor: '#102a33d9', borderRadius: 12, borderWidth: 1, borderColor: '#77a9b07c',
    padding: 3, gap: 2},
  slot: {minWidth: 51, minHeight: 42, paddingHorizontal: 5, borderRadius: 7, gap: 1,
    justifyContent: 'center', alignItems: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent'},
  slotSelected: {backgroundColor: '#375056', borderBottomColor: MINT},
  slotText: {color: '#f3deee', fontSize: 9, fontWeight: '800', textTransform: 'uppercase'},
  slotTextSelected: {color: MINT},
  action: {minHeight: 48, paddingHorizontal: 17, borderRadius: 10, backgroundColor: PINK, borderBottomWidth: 3,
    borderColor: '#c365a1', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9},
  secondary: {backgroundColor: '#3b2a49', borderColor: '#695071', borderWidth: 1, borderBottomWidth: 2},
  dimmed: {opacity: 0.70, transform: [{scale: 0.97}]},
  actionText: {color: INK, fontWeight: '900', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.55},
  secondaryText: {color: WHITE},
  shade: {...StyleSheet.absoluteFillObject, backgroundColor: '#100d1cbd', alignItems: 'center', justifyContent: 'center', padding: 12},
  panel: {borderColor: '#bb81bd', borderWidth: 1, borderRadius: 16, padding: 15, width: '100%', maxWidth: 575,
    maxHeight: '100%', gap: 9},
  panelHeader: {flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 2},
  panelAccent: {width: 4, height: 25, borderRadius: 1, backgroundColor: MINT, transform: [{skewX: '-12deg'}]},
  panelTitle: {color: WHITE, fontSize: 31, fontWeight: '900', fontStyle: 'italic', letterSpacing: 0.5, textTransform: 'uppercase'},
  panelDetail: {color: '#e6d3e6', fontSize: 14},
  panelActions: {flexDirection: 'row', flexWrap: 'wrap', gap: 7},
  panelScroll: {flexGrow: 0, flexShrink: 1},
  fleetRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10,
    paddingVertical: 8, borderBottomColor: '#ffffff23', borderBottomWidth: 1},
  fleetText: {flex: 1, gap: 3},
  fleetName: {color: WHITE, fontSize: 14, fontWeight: '800'},
  balance: {color: MINT, marginLeft: 'auto', fontSize: 14, fontWeight: '900'},
  error: {color: '#ffc6ae', fontSize: 12},
});

````

## scripts/build_open_city_bikes.py

````python
"""Build clearly labeled primitive bike placeholders; replace meshes without changing IDs."""
from build_open_city_assets import Mesh

SPECS = [('superbike', '#ff536d', 2.15), ('naked', '#51e7c5', 2.05),
         ('scooter', '#ffc46b', 1.95), ('cruiser', '#9389ff', 2.45)]


def build():
    parts = []
    for name, color, length in SPECS:
        mesh = Mesh()
        for z in (-length * .34, length * .34):
            # Rings in the YZ plane form tires with visible metallic hubs.
            import math
            for i in range(16):
                a, b = (math.tau * n / 16 for n in (i, i + 1))
                for side in (-1, 1):
                    points = [(side * .115, .34 + math.sin(t) * r, z + math.cos(t) * r)
                              for t, r in ((a, .32), (b, .32), (b, .15), (a, .15))]
                    mesh.face(points[::side], (side, 0, 0), '#20252c', 'car_rubber')
                mesh.box(0, .26, z, .25, .16, .16, '#bac7cf', 'metal')
        mesh.box(0, .42, 0, .28, .20, length * .65, '#455261', 'metal')
        mesh.box(0, .74, -.20, .43, .13, .64, '#202934', 'car_rubber')
        mesh.box(0, .63, .28, .47, .35, .55, color, 'car_paint')
        if name == 'superbike':
            mesh.box(0, .48, .60, .55, .48, .38, color, 'car_paint')
            mesh.box(0, 1.04, .64, .39, .19, .10, '#416274', 'glass')
        if name == 'scooter':
            mesh.box(0, .36, .58, .50, .67, .16, color, 'car_paint')
        if name == 'cruiser':
            mesh.box(.22, .36, -.28, .10, .09, .84, '#bdc9cf', 'metal')
        mesh.box(0, .34, length * .34, .12, .64, .09, '#bec7ca', 'metal')
        mesh.box(0, 1.00, .51, .75, .07, .08, '#3c4650', 'metal')
        mesh.box(0, .91, .67, .28, .11, .08, '#e6f9ff', 'car_head')
        mesh.box(0, .78, -.68, .24, .07, .06, '#ff364e', 'car_tail')
        parts.append((name, mesh, None, None))
        rider = Mesh()
        rider.box(0, .88, -.18, .40, .48, .28, '#25394b')
        rider.box(0, 1.36, -.08, .29, .31, .30, color, 'sports_paint')
        rider.box(0, 1.45, .08, .25, .09, .02, '#273344', 'glass')
        for side in (-1, 1):
            rider.box(side * .26, .50, -.10, .15, .43, .18, '#28323f')
            rider.box(side * .25, 1.03, .18, .12, .12, .62, '#25394b')
        parts.append((name + '_rider', rider, None, None))
    Mesh().write('player_bikes_placeholder', parts=parts)


if __name__ == '__main__':
    build()

````

## __tests__/OpenCity/bikes.test.js

````javascript
import {BIKES, BIKE_IDS, bikeTelemetry} from '../../src/Games/OpenCity/bikes';
import {createWorld, restoreLocation, stepWorld, toggleVehicle} from '../../src/Games/OpenCity/simulation';

function ride(id) {
  const world = createWorld();
  restoreLocation(world, {x: -24, z: 57.8, yaw: Math.PI / 2, walking: false, vehicle: id, altitude: 0}, true);
  return world;
}

test.each(BIKE_IDS)('%s uses the existing stop-and-exit flow and can be entered again', id => {
  const world = ride(id);
  expect(world.walking).toBe(false);
  expect(world.roadLength).toBe(BIKES[id].length);
  toggleVehicle(world);
  expect(world.walking).toBe(true);
  toggleVehicle(world);
  expect(world.walking).toBe(false);
});

test('superbike accelerates faster than a car and bike charge stays usable', () => {
  const bike = ride('superbike');
  const car = ride('ferrari');
  for (let i = 0; i < 30; i += 1) {
    stepWorld(bike, 0, 0, 1, 0, 0, 0);
    stepWorld(car, 0, 0, 1, 0, 0, 0);
  }
  expect(bike.speed).toBeGreaterThan(car.speed);
  expect(bike.bikeCharge).toBeLessThan(1);
  expect(bike.bikeCharge).toBeGreaterThan(0);
});

test('lean scales with speed, reverses with steering, and settles while stopped', () => {
  expect(bikeTelemetry('superbike', 0, 1).lean).toBeCloseTo(0);
  expect(bikeTelemetry('superbike', 20, 1).lean).toBeLessThan(0);
  expect(bikeTelemetry('superbike', 20, -1).lean).toBeGreaterThan(0);
  expect(bikeTelemetry('superbike', 20, 1).rpm).toBeLessThanOrEqual(1);
});

````

