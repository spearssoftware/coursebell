// Lets Android ring bells on the minute. Without an exact-alarm permission,
// Android 12+ delivers a scheduled notification inside a window that grows
// with how far ahead it was booked: a bell booked three minutes out arrived
// 52 seconds late on an Android 17 emulator.
//
// USE_EXACT_ALARM (Android 13+) is granted at install with nothing for the
// user to switch on. Google Play allows it only for alarm, timer and calendar
// apps, and asks for a declaration in the Play Console. Android 12 only has
// SCHEDULE_EXACT_ALARM, which is granted by default there; maxSdkVersion keeps
// its "Alarms & reminders" switch out of Settings on newer versions.
const { withAndroidManifest } = require('expo/config-plugins');

const PERMISSIONS = [
  { 'android:name': 'android.permission.USE_EXACT_ALARM' },
  { 'android:name': 'android.permission.SCHEDULE_EXACT_ALARM', 'android:maxSdkVersion': '32' },
];

module.exports = function withExactAlarms(config) {
  return withAndroidManifest(config, (config) => {
    const { manifest } = config.modResults;
    const names = PERMISSIONS.map((p) => p['android:name']);
    manifest['uses-permission'] = [
      ...(manifest['uses-permission'] ?? []).filter((p) => !names.includes(p.$['android:name'])),
      ...PERMISSIONS.map(($) => ({ $ })),
    ];
    return config;
  });
};
