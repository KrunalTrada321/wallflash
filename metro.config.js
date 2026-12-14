const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');
const { wrapWithReanimatedMetroConfig } = require('react-native-reanimated/metro-config');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('metro-config').MetroConfig}
 */
const defaultConfig = getDefaultConfig(__dirname);
const config = {
    resetCache: true,
    resolver: {
        assetExts: [...defaultConfig.resolver.assetExts, 'glb'],
    },
};

module.exports = wrapWithReanimatedMetroConfig(
    mergeConfig(defaultConfig, config)
  );
