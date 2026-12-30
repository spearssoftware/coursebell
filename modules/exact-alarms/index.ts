import { Linking } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

interface ExactAlarmsModule {
  canScheduleExactAlarms(): boolean;
  openExactAlarmSettings(): Promise<void>;
}

// Registered on Android only (expo-module.config.json). Elsewhere, or in a build
// without it, exact alarms read as allowed, so nothing asks to change a setting.
const native = requireOptionalNativeModule<ExactAlarmsModule>('ExactAlarms');

export function canScheduleExactAlarms(): boolean {
  return native?.canScheduleExactAlarms() ?? true;
}

export async function openExactAlarmSettings(): Promise<void> {
  try {
    await native?.openExactAlarmSettings();
  } catch {
    // Neither of the app's settings screens opened; the main one is the last resort.
    await Linking.sendIntent('android.settings.SETTINGS').catch((e) =>
      console.warn('Could not open settings', e),
    );
  }
}
