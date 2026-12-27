import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

interface ExactAlarmsModule {
  canScheduleExactAlarms(): boolean;
  openExactAlarmSettings(): Promise<void>;
}

// Android only. Elsewhere, or in a build without the native module, report
// exact alarms as allowed so nothing asks the teacher to change a setting.
const native =
  Platform.OS === 'android' ? requireOptionalNativeModule<ExactAlarmsModule>('ExactAlarms') : null;

export function canScheduleExactAlarms(): boolean {
  return native?.canScheduleExactAlarms() ?? true;
}

export async function openExactAlarmSettings(): Promise<void> {
  try {
    await native?.openExactAlarmSettings();
  } catch (e) {
    console.warn('Could not open exact alarm settings', e);
  }
}
