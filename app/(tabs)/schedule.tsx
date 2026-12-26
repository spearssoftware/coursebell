import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useScheduleStore } from '../../src/store/schedule-store';
import { EmptyState } from '../../src/components/EmptyState';
import { isProNow, isProOffered, LockBadge, useProGate } from '../../src/components/ProLock';
import { DayTypeNameModal } from '../../src/components/DayTypeNameModal';
import { PeriodSwatch } from '../../src/components/PeriodRow';
import { formatTimeDisplay } from '../../src/lib/time-utils';
import { colors, spacing, borderRadius, fontSize } from '../../src/theme';

const WEEKDAYS = [
  { dayOfWeek: 1, name: 'Monday', abbrev: 'Mon' },
  { dayOfWeek: 2, name: 'Tuesday', abbrev: 'Tue' },
  { dayOfWeek: 3, name: 'Wednesday', abbrev: 'Wed' },
  { dayOfWeek: 4, name: 'Thursday', abbrev: 'Thu' },
  { dayOfWeek: 5, name: 'Friday', abbrev: 'Fri' },
];

export default function ScheduleScreen() {
  const { days, dayTypes, weekdayChoices, overrides, addDayType, isLoaded } = useScheduleStore();
  const router = useRouter();
  const { isPro, requirePro } = useProGate();
  const [showAddDayType, setShowAddDayType] = useState(false);
  // A refund while the sheet is open closes it, so it cannot reopen when Pro returns.
  useEffect(() => {
    if (!isPro) setShowAddDayType(false);
  }, [isPro]);
  const today = new Date().getDay();

  if (!isLoaded) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {WEEKDAYS.map(({ dayOfWeek, name, abbrev }) => {
        const usedType = isPro
          ? dayTypes.find((t) => t.id === weekdayChoices[dayOfWeek as keyof typeof weekdayChoices])
          : undefined;
        // Preview what rings: the day type's periods while the weekday uses one.
        const periods = usedType?.periods ?? days.find((d) => d.dayOfWeek === dayOfWeek)?.periods ?? [];
        const isToday = dayOfWeek === today;

        return (
          <TouchableOpacity
            key={dayOfWeek}
            style={[styles.card, isToday && styles.todayCard]}
            onPress={() => router.push(`/day/${dayOfWeek}`)}
            activeOpacity={0.7}
          >
            <View style={styles.cardHeader}>
              <View style={styles.dayInfo}>
                <Text style={[styles.dayAbbrev, isToday && styles.todayText]}>{abbrev}</Text>
                <Text style={[styles.dayName, isToday && styles.todayText]}>{name}</Text>
              </View>
              {usedType && (
                <Text style={styles.usesText} numberOfLines={1}>
                  Uses “{usedType.name}”
                </Text>
              )}
              <View style={styles.headerRight}>
                <Text style={styles.periodCount}>
                  {periods.length} {periods.length === 1 ? 'period' : 'periods'}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
              </View>
            </View>

            {periods.length > 0 ? (
              <View style={styles.periodsList}>
                {periods.slice(0, 4).map((p) => (
                  <View key={p.id} style={styles.periodPreview}>
                    <Text style={styles.periodTime} numberOfLines={1}>
                      {formatTimeDisplay(p.startTime)}
                    </Text>
                    {isPro && <PeriodSwatch colour={p.colour} />}
                    <Text style={styles.periodLabel} numberOfLines={1}>
                      {p.label}
                    </Text>
                  </View>
                ))}
                {periods.length > 4 && (
                  <Text style={styles.moreText}>+{periods.length - 4} more</Text>
                )}
              </View>
            ) : (
              <EmptyState
                icon="calendar-outline"
                title="No periods"
                subtitle={usedType ? `“${usedType.name}” has no periods` : 'Tap to add your first period'}
              />
            )}
          </TouchableOpacity>
        );
      })}

      {(isPro || isProOffered()) && (
        <View style={[styles.listCard, styles.calendarRow]}>
          <TouchableOpacity
            style={[styles.listRow, styles.lastRow]}
            // A refunded user still sees their dates, read-only.
            onPress={() => (overrides.length > 0 ? router.push('/calendar') : requirePro(() => router.push('/calendar')))}
            activeOpacity={0.6}
          >
            <View style={styles.dayInfo}>
              <Ionicons name="calendar-outline" size={20} color={isPro ? colors.primary : colors.textTertiary} />
              <Text style={[styles.addRowLabel, !isPro && styles.lockedText]}>Calendar</Text>
            </View>
            <View style={styles.headerRight}>
              {!isPro && <LockBadge />}
              <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
            </View>
          </TouchableOpacity>
        </View>
      )}

      {(isPro || isProOffered()) && (
        <>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Day Types</Text>
            {!isPro && <LockBadge />}
          </View>
          <View style={styles.listCard}>
            {dayTypes.map((dayType) => (
              <TouchableOpacity
                key={dayType.id}
                style={styles.listRow}
                onPress={() => requirePro(() => router.push(`/day-type/${dayType.id}`))}
                activeOpacity={0.6}
              >
                <Text style={[styles.listRowLabel, !isPro && styles.lockedText]} numberOfLines={1}>
                  {dayType.name}
                </Text>
                <View style={styles.headerRight}>
                  {isPro ? (
                    <Text style={styles.periodCount}>
                      {dayType.periods.length} {dayType.periods.length === 1 ? 'period' : 'periods'}
                    </Text>
                  ) : (
                    <LockBadge />
                  )}
                  <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
                </View>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={[styles.listRow, styles.lastRow]}
              onPress={() => requirePro(() => setShowAddDayType(true))}
              activeOpacity={0.6}
            >
              <View style={styles.dayInfo}>
                <Ionicons name="add-circle-outline" size={20} color={isPro ? colors.primary : colors.textTertiary} />
                <Text style={[styles.addRowLabel, !isPro && styles.lockedText]}>Add Day Type</Text>
              </View>
              {!isPro && <LockBadge />}
            </TouchableOpacity>
          </View>
        </>
      )}

      <DayTypeNameModal
        visible={showAddDayType}
        title="New Day Type"
        dayTypes={dayTypes}
        onSave={async (name) => {
          if (!isProNow()) {
            setShowAddDayType(false);
            return;
          }
          const id = await addDayType(name);
          setShowAddDayType(false);
          if (id) router.push(`/day-type/${id}`);
        }}
        onCancel={() => setShowAddDayType(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xl * 2,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  todayCard: {
    borderWidth: 1.5,
    borderColor: colors.primaryLight,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  dayInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dayAbbrev: {
    fontSize: fontSize.sm,
    fontWeight: '700',
    color: colors.textSecondary,
    width: 36,
  },
  dayName: {
    fontSize: fontSize.lg,
    fontWeight: '600',
    color: colors.text,
  },
  todayText: {
    color: colors.primary,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  periodCount: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
  },
  periodsList: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  periodPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  periodTime: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    width: 72,
    fontVariant: ['tabular-nums'],
  },
  periodLabel: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    flex: 1,
  },
  usesText: {
    flex: 1,
    textAlign: 'right',
    marginHorizontal: spacing.sm,
    fontSize: fontSize.xs,
    color: colors.primary,
    fontWeight: '600',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  sectionTitle: {
    fontSize: fontSize.xs,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  listCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  calendarRow: {
    marginTop: spacing.lg,
  },
  listRowLabel: {
    flex: 1,
    fontSize: fontSize.md,
    fontWeight: '500',
    color: colors.text,
    marginRight: spacing.sm,
  },
  addRowLabel: {
    fontSize: fontSize.md,
    fontWeight: '500',
    color: colors.primary,
  },
  lockedText: {
    color: colors.textTertiary,
  },
  moreText: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    fontStyle: 'italic',
    marginTop: 2,
  },
});
