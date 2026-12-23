# Local npm dependencies

The two archives contain the upstream npm packages with Wallflash’s native fixes included. The root `package.json` and lockfile install the archives directly with `npm install`.

- `react-native-filament-1.11.0-wallflash.1.tgz` is based on upstream `react-native-filament@1.11.0`. It includes the Android rendering surface and frame scheduling fixes, plus the existing shared-value and render callback changes.
- `react-native-worklets-core-1.6.3-wallflash.1.tgz` is based on upstream `react-native-worklets-core@1.6.3`. It ensures the Android Prefab headers directory exists during Gradle configuration.
