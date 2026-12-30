// Lets Android ring bells on the minute. Without an exact-alarm permission,
// Android 12+ delivers a scheduled notification inside a window that grows
// with how far ahead it was booked: a bell booked three minutes out arrived
// 52 seconds late on an Android 17 emulator.
//
// SCHEDULE_EXACT_ALARM, not USE_EXACT_ALARM: Google Play allows USE_EXACT_ALARM
// only for alarm, timer and calendar apps. SCHEDULE_EXACT_ALARM is granted by
// default on Android 12 and 13, but from Android 14 a fresh install starts
// without it, so onboarding and the Today screen send the teacher to its
// "Alarms & reminders" switch (modules/exact-alarms).
const { withAndroidManifest } = require('expo/config-plugins');

const PERMISSIONS = [{ 'android:name': 'android.permission.SCHEDULE_EXACT_ALARM' }];
// Dropped from an android/ folder left over from an earlier prebuild.
const REMOVED = ['android.permission.USE_EXACT_ALARM'];

module.exports = function withExactAlarms(config) {
  return withAndroidManifest(config, (config) => {
    const { manifest } = config.modResults;
    const names = [...PERMISSIONS.map((p) => p['android:name']), ...REMOVED];
    manifest['uses-permission'] = [
      ...(manifest['uses-permission'] ?? []).filter((p) => !names.includes(p.$['android:name'])),
      ...PERMISSIONS.map(($) => ({ $ })),
    ];
    return config;
  });
};
