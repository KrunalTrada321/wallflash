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
