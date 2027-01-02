import { useEffect, useMemo, useState, useCallback } from 'react';
import { AppState, Linking, Platform, View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { Ionicons } from '@expo/vector-icons';
import { useScheduleStore } from '../../src/store/schedule-store';
import { useSettingsStore } from '../../src/store/settings-store';
import { selectIsPro, useProStore } from '../../src/store/pro-store';
import { resolveDay } from '../../src/lib/day-resolver';
import { CountdownTimer } from '../../src/components/CountdownTimer';
import { computeBellTimes, requestNotificationPermissions } from '../../src/lib/bell-engine';
import { canScheduleExactAlarms, openExactAlarmSettings } from '../../modules/exact-alarms';
import { PeriodRow } from '../../src/components/PeriodRow';
import { EmptyState } from '../../src/components/EmptyState';
import { useReviewPrompt } from '../../src/review-prompt';
import { endsAfterStart, getCurrentTime, isTimeBefore, isTimeAfterOrEqual, formatTimeDisplay } from '../../src/lib/time-utils';
import { colors, spacing, borderRadius, fontSize } from '../../src/theme';
import type { Period } from '../../src/types';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// A period whose end was slipped to AM rings no end bell (see endsAfterStart),
// so it has no real end: treat it as over once it starts, never active.
function periodEnd(p: Period): string {
  return endsAfterStart(p.startTime, p.endTime) ? p.endTime : p.startTime;
}

function getActivePeriodIndex(periods: Period[], now: string): number {
  return periods.findIndex(
    (p) => isTimeAfterOrEqual(now, p.startTime) && isTimeBefore(now, periodEnd(p)),
  );
}

function toHHMM(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function TodayScreen() {
  useReviewPrompt();
  const { days, dayTypes, weekdayChoices, overrides, isLoaded } = useScheduleStore();
  const isPro = useProStore(selectIsPro);
  const warningMinutes = useSettingsStore((s) => s.warningMinutes);
  const notificationsEnabled = useSettingsStore((s) => s.notificationsEnabled);
  const isMutedToday = useSettingsStore((s) => s.isMutedToday());
  const toggleMuteToday = useSettingsStore((s) => s.toggleMuteToday);
  const muted = !notificationsEnabled || isMutedToday;
  const [now, setNow] = useState(getCurrentTime);
  const [banner, setBanner] = useState<'blocked' | 'exactAlarms' | null>(null);

  useEffect(() => {
    const interval = setInterval(() => setNow(getCurrentTime()), 1000);
    return () => clearInterval(interval);
  }, []);

  // Re-checked on foreground too: returning from Settings doesn't refocus the tab.
  useFocusEffect(
    useCallback(() => {
      if (!notificationsEnabled) {
        setBanner(null);
        return;
      }
      const check = () =>
        Notifications.getPermissionsAsync().then(({ status }) => {
          if (status !== 'granted') setBanner('blocked');
          else setBanner(canScheduleExactAlarms() ? null : 'exactAlarms');
        });
      check();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') check();
      });
      return () => sub.remove();
    }, [notificationsEnabled]),
  );

  const handlePermissionBannerPress = async () => {
    // Android stops showing its prompt after two refusals, and has none before
    // Android 13. The system settings screen is then the only way to allow bells.
    if (Platform.OS === 'android' && !(await Notifications.getPermissionsAsync()).canAskAgain) {
      await Linking.openSettings();
      return;
    }
    await requestNotificationPermissions();
  };

  const today = new Date().getDay();
  // `now` changes each minute, so the resolved day follows midnight.
  const resolved = useMemo(
    () => resolveDay(new Date(), { days, dayTypes, weekdayChoices, overrides, isPro }),
    [days, dayTypes, weekdayChoices, overrides, isPro, now],
  );
  const periods = resolved.periods;

  const activePeriodIndex = getActivePeriodIndex(periods, now);
  // The engine's own bells, so the countdown matches what iOS will ring.
  // `now` is in the deps so this recomputes each minute.
  const nextBell = useMemo(() => {
    const bell = computeBellTimes(periods, warningMinutes, new Date())[0];
    return bell && { label: bell.label, time: toHHMM(bell.triggerDate) };
  }, [periods, warningMinutes, now]);
  const allDone =
    periods.length > 0 &&
    isTimeAfterOrEqual(now, periodEnd(periods[periods.length - 1]));

  const dateStr = new Date().toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  if (!isLoaded) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.dayName}>{DAY_NAMES[today]}</Text>
        <Text style={styles.date}>{dateStr}</Text>
        {resolved.kind === 'day-type' && <Text style={styles.dayTypeName}>{resolved.name}</Text>}
        {resolved.kind === 'no-school' && (
          <Text style={styles.dayTypeName}>
            {resolved.label ? `No school — ${resolved.label}` : 'No school'}
          </Text>
        )}
      </View>

      {banner && (
        <TouchableOpacity
          style={styles.permissionBanner}
          onPress={banner === 'blocked' ? handlePermissionBannerPress : openExactAlarmSettings}
          activeOpacity={0.8}
        >
          <Ionicons
            name={banner === 'blocked' ? 'warning-outline' : 'time-outline'}
            size={16}
            color={colors.white}
          />
          <Text style={styles.permissionBannerText}>
            {banner === 'blocked'
              ? "Notifications are blocked in device Settings — bells won't ring"
              : 'Bells can ring late — tap to allow Alarms & reminders'}
          </Text>
        </TouchableOpacity>
      )}

      {periods.length > 0 && (
        <TouchableOpacity
          style={[styles.muteButton, muted && styles.muteButtonActive]}
          onPress={toggleMuteToday}
          activeOpacity={0.7}
        >
          <Ionicons
            name={muted ? 'notifications-off' : 'notifications-outline'}
            size={18}
            color={muted ? colors.white : colors.textSecondary}
          />
          <Text style={[styles.muteButtonText, muted && styles.muteButtonTextActive]}>
            {muted ? 'Bells Muted Today' : 'Mute Today'}
          </Text>
        </TouchableOpacity>
      )}

      {!muted && nextBell ? (
        <View style={styles.countdownCard}>
          <Text style={styles.countdownLabel}>Next Bell</Text>
          <CountdownTimer targetTime={nextBell.time} />
          <Text style={styles.nextPeriodLabel}>
            {nextBell.label} at {formatTimeDisplay(nextBell.time)}
          </Text>
        </View>
      ) : allDone ? (
        <View style={[styles.countdownCard, styles.doneCard]}>
          <Text style={styles.doneEmoji}>{'\uD83C\uDF89'}</Text>
          <Text style={styles.doneText}>All done for today!</Text>
        </View>
      ) : null}

      {periods.length > 0 ? (
        <View style={styles.periodsSection}>
          <Text style={styles.sectionTitle}>Schedule</Text>
          {periods.map((period, index) => (
            <PeriodRow
              key={period.id}
              period={period}
              isActive={index === activePeriodIndex}
              isPast={isTimeAfterOrEqual(now, periodEnd(period))}
            />
          ))}
        </View>
      ) : resolved.kind === 'no-school' ? (
        <EmptyState icon="sunny-outline" title="No bells today" subtitle="Enjoy the day off" />
      ) : resolved.kind === 'day-type' ? (
        <EmptyState icon="calendar-outline" title="No bells today" subtitle={`“${resolved.name}” has no periods`} />
      ) : (
        <EmptyState
          icon="calendar-outline"
          title="No schedule today"
          subtitle="Add periods for this day in the Schedule tab"
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xl * 2,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: spacing.lg,
    paddingTop: spacing.sm,
  },
  dayName: {
    fontSize: fontSize.xxl,
    fontWeight: '700',
    color: colors.text,
  },
  date: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  dayTypeName: {
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.primary,
    marginTop: spacing.xs,
  },
  permissionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accent,
    borderRadius: borderRadius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  permissionBannerText: {
    flex: 1,
    fontSize: fontSize.sm,
    fontWeight: '600',
    color: colors.white,
  },
  muteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    alignSelf: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.xl,
    backgroundColor: colors.surfaceSecondary,
    marginBottom: spacing.lg,
  },
  muteButtonActive: {
    backgroundColor: colors.accent,
  },
  muteButtonText: {
    fontSize: fontSize.sm,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  muteButtonTextActive: {
    color: colors.white,
  },
  countdownCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    marginBottom: spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  countdownLabel: {
    fontSize: fontSize.sm,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: spacing.xs,
  },
  nextPeriodLabel: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
    marginTop: spacing.sm,
  },
  doneCard: {
    backgroundColor: colors.successLight,
  },
  doneEmoji: {
    fontSize: 36,
    marginBottom: spacing.sm,
  },
  doneText: {
    fontSize: fontSize.lg,
    fontWeight: '600',
    color: colors.success,
  },
  periodsSection: {
    gap: spacing.xs,
  },
  sectionTitle: {
    fontSize: fontSize.sm,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: spacing.sm,
  },
});
