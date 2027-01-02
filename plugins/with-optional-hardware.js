// Keeps Google Play from hiding CourseBell on devices that lack hardware it can
// do without, which covers many school Chromebooks. Play treats each of these
// as required unless the manifest says otherwise: the CAMERA permission implies
// a rear camera with autofocus, the portrait lock implies a portrait screen,
// and every app is assumed to need a touchscreen.
const { withAndroidManifest } = require('expo/config-plugins');

const OPTIONAL_FEATURES = [
  'android.hardware.camera',
  'android.hardware.camera.autofocus',
  'android.hardware.screen.portrait',
  'android.hardware.touchscreen',
];

module.exports = function withOptionalHardware(config) {
  return withAndroidManifest(config, (config) => {
    const { manifest } = config.modResults;
    manifest['uses-feature'] = [
      ...(manifest['uses-feature'] ?? []).filter((f) => !OPTIONAL_FEATURES.includes(f.$['android:name'])),
      ...OPTIONAL_FEATURES.map((name) => ({ $: { 'android:name': name, 'android:required': 'false' } })),
    ];
    return config;
  });
};
