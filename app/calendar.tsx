import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, AppState } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Redirect } from 'expo-router';
import { getLocales } from 'expo-localization';
import { useScheduleStore } from '../src/store/schedule-store';
import { isProNow, isProOffered, LockBadge, useProGate } from '../src/components/ProLock';
import { EmptyState } from '../src/components/EmptyState';
import { OverrideEditor, formatDateKey } from '../src/components/OverrideEditor';
import { CountryPicker } from '../src/components/CountryPicker';
import { dateKey, msUntilNextMidnight, parseDateKey } from '../src/lib/time-utils';
import { colors, spacing, borderRadius, fontSize } from '../src/theme';
import type { DateOverride } from '../src/types';

export default function CalendarScreen() {
  const {
    dayTypes,
    overrides,
    addOverrides,
    updateOverride,
    deleteOverride,
    importHolidays,
    removeImportedHolidays,
  } = useScheduleStore();
  const { isPro, requirePro } = useProGate();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<DateOverride | undefined>(undefined);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [today, setToday] = useState(() => new Date());
  const todayKey = dateKey(today);

  // Move "today" on at local midnight and when the app returns, so past dates leave the list.
  useEffect(() => {
    const timer = setTimeout(() => setToday(new Date()), msUntilNextMidnight());
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setToday(new Date());
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [today]);

  // A refund closes any open editor; changes confirmed after it are ignored below.
  useEffect(() => {
    if (isPro) return;
    setEditorOpen(false);
    setEditing(undefined);
    setPickerOpen(false);
  }, [isPro]);
  const upcoming = overrides.filter((o) => o.date >= todayKey);
  const hasImported = overrides.some((o) => o.source === 'holiday');
  const region = useMemo(() => getLocales()[0]?.regionCode ?? undefined, []);

  const describe = (o: DateOverride) =>
    o.kind === 'no-school'
      ? 'No school'
      : dayTypes.find((t) => t.id === o.dayTypeId)?.name ?? 'Missing day type';

  const openEditor = (entry?: DateOverride) =>
    requirePro(() => {
      setEditing(entry);
      setEditorOpen(true);
    });

  const closeEditor = () => {
    setEditorOpen(false);
    setEditing(undefined);
  };

  /** Runs a calendar change and says so if it could not be saved. */
  const attempt = async (change: () => Promise<unknown>) => {
    try {
      await change();
    } catch (e) {
      console.warn('Calendar change failed', e);
      Alert.alert('Calendar', 'The change could not be saved. Please try again.');
    }
  };

  const importing = useRef(false);
  const handleImport = async (country: string) => {
    setPickerOpen(false);
    // A second tap on Add while the sheet slides away must not import twice.
    if (importing.current || !isProNow()) return;
    importing.current = true;
    try {
      const result = await importHolidays(country, new Date());
      const message = [
        `Added ${result.added} holidays. Skipped ${result.skipped} dates that already had an entry.`,
        result.dataEnds ? `Holiday data ends ${formatDateKey(result.dataEnds)}.` : null,
      ]
        .filter(Boolean)
        .join(' ');
      Alert.alert('Public Holidays', message);
    } catch (e) {
      console.warn('Holiday import failed', e);
      Alert.alert('Public Holidays', 'The holidays could not be saved. Please try again.');
    } finally {
      importing.current = false;
    }
  };

  const handleRemoveImported = () =>
    requirePro(() =>
      Alert.alert('Remove Imported Holidays', 'Hand-made dates are kept.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => isProNow() && attempt(removeImportedHolidays) },
      ]),
    );

  // Pro is not offered on Android, and free users' dates never ring.
  if (!isPro && !isProOffered()) return <Redirect href="/" />;

  return (
    <>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <ActionRow icon="add-circle-outline" label="Add Date" locked={!isPro} onPress={() => openEditor()} />
          <ActionRow
            icon="flag-outline"
            label="Add Public Holidays"
            locked={!isPro}
            onPress={() => requirePro(() => setPickerOpen(true))}
            last={!hasImported}
          />
          {hasImported && (
            <ActionRow
              icon="trash-outline"
              label="Remove Imported Holidays"
              locked={!isPro}
              destructive
              onPress={handleRemoveImported}
              last
            />
          )}
        </View>

        <Text style={styles.sectionTitle}>Upcoming</Text>
        {upcoming.length === 0 ? (
          <EmptyState
            icon="calendar-outline"
            title="No dates yet"
            subtitle="Add a date to give it no school or a day type"
          />
        ) : (
          <View style={styles.card}>
            {upcoming.map((o, index) => (
              <TouchableOpacity
                key={o.date}
                style={[styles.row, index === upcoming.length - 1 && styles.lastRow]}
                onPress={() => openEditor(o)}
                activeOpacity={0.6}
              >
                <View style={styles.rowText}>
                  <Text style={styles.date}>{formatDateKey(o.date)}</Text>
                  <Text style={styles.detail} numberOfLines={1}>
                    {o.label ? `${describe(o)} — ${o.label}` : describe(o)}
                  </Text>
                </View>
                {isPro ? (
                  <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
                ) : (
                  <LockBadge />
                )}
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      <OverrideEditor
        visible={editorOpen}
        editing={editing}
        dayTypes={dayTypes}
        overrides={overrides}
        today={editing ? parseDateKey(editing.date) : today}
        onSave={async (dates, entry) => {
          closeEditor();
          if (!isProNow()) return;
          await attempt(() => (editing ? updateOverride(editing.date, entry) : addOverrides(dates, entry)));
        }}
        onDelete={async (date) => {
          closeEditor();
          if (isProNow()) await attempt(() => deleteOverride(date));
        }}
        onCancel={closeEditor}
      />

      <CountryPicker
        visible={pickerOpen}
        initialCode={region}
        onConfirm={handleImport}
        onCancel={() => setPickerOpen(false)}
      />
    </>
  );
}

function ActionRow({
  icon,
  label,
  locked,
  destructive,
  last,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  locked: boolean;
  destructive?: boolean;
  last?: boolean;
  onPress: () => void;
}) {
  const tint = locked ? colors.textTertiary : destructive ? colors.danger : colors.primary;
  return (
    <TouchableOpacity style={[styles.row, last && styles.lastRow]} onPress={onPress} activeOpacity={0.6}>
      <View style={styles.action}>
        <Ionicons name={icon} size={20} color={tint} />
        <Text style={[styles.actionLabel, { color: tint }]}>{label}</Text>
      </View>
      {locked && <LockBadge />}
    </TouchableOpacity>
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
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
  },
  sectionTitle: {
    fontSize: fontSize.xs,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  row: {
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
  rowText: {
    flex: 1,
    marginRight: spacing.sm,
  },
  date: {
    fontSize: fontSize.md,
    fontWeight: '500',
    color: colors.text,
  },
  detail: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginTop: 2,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  actionLabel: {
    fontSize: fontSize.md,
    fontWeight: '500',
  },
});
