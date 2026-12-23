# Local npm dependencies

These archives contain the upstream npm packages with Wallflash’s native fixes included. The root `package.json` and lockfile install the archives directly with `npm install`.

- `react-native-filament-1.11.0-wallflash.1.tgz` is based on upstream `react-native-filament@1.11.0`. It includes the Android rendering surface and frame scheduling fixes, plus the existing shared-value and render callback changes.
- `react-native-iap-13.0.4-wallflash.1.tgz` is based on upstream `react-native-iap@13.0.4`. The Android Play module uses Billing 8's pending purchase parameters and product query result. The legacy native purchase history method rejects with an unsupported-feature error. Wallflash restores currently owned purchases through `getAvailablePurchases`.
- `react-native-worklets-core-1.6.3-wallflash.1.tgz` is based on upstream `react-native-worklets-core@1.6.3`. It ensures the Android Prefab headers directory exists during Gradle configuration.
