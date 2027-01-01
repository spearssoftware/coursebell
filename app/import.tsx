import { useEffect } from 'react';
import { Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useScheduleStore } from '../src/store/schedule-store';
import { useSettingsStore } from '../src/store/settings-store';
import { decodeShare } from '../src/lib/qr-codec';
import { isProNow, isProOffered } from '../src/components/ProLock';
import {
  IMPORT_FAILED,
  nothingForFreeMessage,
  decodeLinkData,
  importedDayCount,
  importedMessage,
  nothingForFreeUser,
} from '../src/lib/share-import';

export default function ImportScreen() {
  const { data, enc } = useLocalSearchParams<{ data: string; enc?: string }>();
  const router = useRouter();
  const importShared = useScheduleStore((s) => s.importShared);
  const setWarningMinutes = useSettingsStore((s) => s.setWarningMinutes);
  // The tabs are not mounted until onboarding is done, so '/' would be blank.
  const home = useSettingsStore((s) => (s.hasCompletedOnboarding ? '/' : '/onboarding'));

  useEffect(() => {
    if (!data) {
      Alert.alert('Invalid Link', 'No schedule data found in this link.', [
        { text: 'OK', onPress: () => router.replace(home) },
      ]);
      return;
    }

    let decoded: string;
    try {
      decoded = decodeLinkData(data, enc);
    } catch {
      Alert.alert('Invalid Link', 'Could not decode schedule data.', [
        { text: 'OK', onPress: () => router.replace(home) },
      ]);
      return;
    }

    const result = decodeShare(decoded);
    if (!result) {
      Alert.alert('Invalid Link', 'This link does not contain a valid CourseBell schedule.', [
        { text: 'OK', onPress: () => router.replace(home) },
      ]);
      return;
    }

    const dayCount = importedDayCount(result);
    Alert.alert(
      'Import Schedule',
      `Found schedule with ${dayCount} day(s) configured.\n\nThis will replace your current schedule.`,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => router.replace(home) },
        {
          text: 'Import',
          onPress: async () => {
            const pro = isProNow();
            if (nothingForFreeUser(result, pro)) {
              Alert.alert('Nothing to Import', nothingForFreeMessage(isProOffered()), [{ text: 'OK', onPress: () => router.replace(home) }]);
              return;
            }
            try {
              await importShared(result, { isPro: pro, source: 'link' });
            } catch (e) {
              console.warn('Import failed', e);
              Alert.alert('Import Failed', IMPORT_FAILED, [{ text: 'OK', onPress: () => router.replace(home) }]);
              return;
            }
            setWarningMinutes(result.warningMinutes);
            Alert.alert('Imported!', importedMessage(result, pro, isProOffered()), [
              { text: 'OK', onPress: () => router.replace(home) },
            ]);
          },
        },
      ],
    );
  }, [data, enc]);

  return null;
}
