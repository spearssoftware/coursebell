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
    // Neither settings screen opened; the system settings app is the last resort.
    await Linking.openSettings().catch((e) => console.warn('Could not open settings', e));
  }
}
