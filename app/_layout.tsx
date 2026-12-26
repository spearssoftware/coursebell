import { useEffect } from 'react';
import { AppState, View, ActivityIndicator, StyleSheet } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { setAudioModeAsync } from 'expo-audio';
import { scheduleBellNotifications } from '../src/lib/bell-engine';
import { msUntilNextMidnight } from '../src/lib/time-utils';
import { registerBellRefreshTask } from '../src/bell-refresh-task';
import { refreshEntitlement } from '../src/lib/purchases';
import { selectIsPro, useProStore } from '../src/store/pro-store';
import { useScheduleStore } from '../src/store/schedule-store';
import { useSettingsStore } from '../src/store/settings-store';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { colors } from '../src/theme';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// Rebooks on every change, whenever the app returns to the foreground, and at
// each local midnight while it stays open (a classroom display may never
// leave the foreground), so the window of booked bells keeps rolling forward.
// A background task rolls it forward while the app isn't opened at all.
// A separate component so schedule edits don't re-render the whole Stack.
function BellScheduler() {
  const days = useScheduleStore((s) => s.days);
  const warningMinutes = useSettingsStore((s) => s.warningMinutes);
  const bellSounds = useSettingsStore((s) => s.bellSounds);
  const notificationsEnabled = useSettingsStore((s) => s.notificationsEnabled);
  const mutedDate = useSettingsStore((s) => s.mutedDate);
  const dayTypes = useScheduleStore((s) => s.dayTypes);
  const weekdayChoices = useScheduleStore((s) => s.weekdayChoices);
  const overrides = useScheduleStore((s) => s.overrides);
  const isPro = useProStore(selectIsPro);

  useEffect(() => {
    registerBellRefreshTask();
  }, []);

  useEffect(() => {
    // Every rebook re-aims the midnight timer, so a timer left overdue by a
    // suspension is dropped when the app returns rather than rebooking again.
    let midnight: ReturnType<typeof setTimeout> | undefined;
    const reschedule = () => {
      clearTimeout(midnight);
      midnight = setTimeout(reschedule, msUntilNextMidnight());
      scheduleBellNotifications({
        days, warningMinutes, notificationsEnabled, bellSounds, mutedDate,
        dayTypes, weekdayChoices, overrides, isPro,
      });
    };
    reschedule();
    // Only a real return from background: inactive -> active also fires when
    // Notification Center or a system alert closes, and nothing changed then.
    let previous = AppState.currentState;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && previous === 'background') reschedule();
      previous = state;
    });
    return () => {
      sub.remove();
      clearTimeout(midnight);
    };
  }, [days, warningMinutes, bellSounds, notificationsEnabled, mutedDate, dayTypes, weekdayChoices, overrides, isPro]);

  return null;
}

export default function RootLayout() {
  const loadData = useScheduleStore((s) => s.loadData);
  const loadHistory = useScheduleStore((s) => s.loadHistory);
  const isScheduleLoaded = useScheduleStore((s) => s.isLoaded);
  const loadSettings = useSettingsStore((s) => s.loadSettings);
  const isSettingsLoaded = useSettingsStore((s) => s.isLoaded);
  const hasCompletedOnboarding = useSettingsStore((s) => s.hasCompletedOnboarding);
  const loadPro = useProStore((s) => s.loadPro);
  const isProLoaded = useProStore((s) => s.isLoaded);

  useEffect(() => {
    loadData();
    loadHistory();
    loadSettings();
    loadPro();
    // Otherwise the audio session keeps iOS's default soloAmbient category and
    // sound previews are muted by the ring/silent switch. Only sets the
    // category — the session is activated on playback, and the default
    // mixWithOthers interruption mode leaves other apps' audio alone.
    setAudioModeAsync({ playsInSilentMode: true }).catch((e) =>
      console.warn('Failed to set audio mode; sound previews may be silent', e),
    );
  }, []);

  // Asks the App Store once the cached answer is loaded, and again whenever the
  // app becomes active, which picks up refunds, revoked Family Sharing, Ask to
  // Buy approvals and purchases restored on another device. Separate from BellScheduler, which mounts only after
  // onboarding and is rebuilt on every schedule edit.
  useEffect(() => {
    if (!isProLoaded) return;
    refreshEntitlement();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshEntitlement();
    });
    return () => sub.remove();
  }, [isProLoaded]);

  if (!isScheduleLoaded || !isSettingsLoaded || !isProLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      {hasCompletedOnboarding && <BellScheduler />}
      <ErrorBoundary>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.primary,
            headerTitleStyle: { color: colors.text, fontWeight: '600' },
            contentStyle: { backgroundColor: colors.background },
          }}
        >
          <Stack.Screen
            name="(tabs)"
            options={{ headerShown: false }}
            redirect={!hasCompletedOnboarding}
          />
          <Stack.Screen
            name="onboarding"
            options={{ headerShown: false }}
            redirect={hasCompletedOnboarding}
          />
          <Stack.Screen
            name="day/[dayOfWeek]"
            options={{
              presentation: 'card',
              headerTitle: 'Edit Day',
              headerBackTitle: 'Schedule',
            }}
          />
          <Stack.Screen
            name="calendar"
            options={{
              presentation: 'card',
              headerTitle: 'Calendar',
              headerBackTitle: 'Schedule',
            }}
          />
          <Stack.Screen
            name="day-type/[id]"
            options={{
              presentation: 'card',
              headerTitle: 'Edit Day Type',
              headerBackTitle: 'Schedule',
            }}
          />
          <Stack.Screen
            name="history"
            options={{
              presentation: 'card',
              headerTitle: 'Schedule History',
              headerBackTitle: 'Settings',
            }}
          />
          <Stack.Screen
            name="import"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="pro"
            options={{
              presentation: 'card',
              headerTitle: 'CourseBell Pro',
              headerBackTitle: 'Back',
            }}
          />
        </Stack>
      </ErrorBoundary>
    </>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
});
