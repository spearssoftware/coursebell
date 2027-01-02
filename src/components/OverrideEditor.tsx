import { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { addDays, dateKey, parseDateKey } from '../lib/time-utils';
import type { OverrideEntry } from '../store/schedule-store';
import { colors, spacing, borderRadius, fontSize } from '../theme';
import type { DateOverride, DayType } from '../types';

interface OverrideEditorProps {
  visible: boolean;
  /** The entry being edited; absent when adding. */
  editing?: DateOverride;
  dayTypes: DayType[];
  overrides: DateOverride[];
  today: Date;
  onSave: (dates: string[], entry: OverrideEntry) => void;
  onDelete: (date: string) => void;
  onCancel: () => void;
}

/** Every date key from `start` through `end`, inclusive. */
export function datesBetween(start: string, end: string): string[] {
  const dates: string[] = [];
  for (let day = parseDateKey(start); dateKey(day) <= end; day = addDays(day, 1)) {
    dates.push(dateKey(day));
  }
  return dates;
}

/** The longest range one save can add: a school year with room to spare. */
export const MAX_RANGE_DAYS = 366;

/** Adds one date or a range, or edits one date's entry. */
export function OverrideEditor({
  visible,
  editing,
  dayTypes,
  overrides,
  today,
  onSave,
  onDelete,
  onCancel,
}: OverrideEditorProps) {
  const [isRange, setIsRange] = useState(false);
  const [start, setStart] = useState(dateKey(today));
  const [end, setEnd] = useState(dateKey(today));
  const [dayTypeId, setDayTypeId] = useState<string | null>(null);
  const [label, setLabel] = useState('');

  useEffect(() => {
    if (!visible) return;
    const date = editing?.date ?? dateKey(today);
    setIsRange(false);
    setStart(date);
    setEnd(date);
    setDayTypeId(editing?.kind === 'day-type' ? editing.dayTypeId ?? null : null);
    setLabel(editing?.label ?? '');
    // Reset only when the editor opens.
  }, [visible]);

  // An editor left open past midnight moves its dates up to the new today.
  const todayKey = dateKey(today);
  useEffect(() => {
    if (!visible || editing) return;
    setStart((current) => (current < todayKey ? todayKey : current));
    setEnd((current) => (current < todayKey ? todayKey : current));
  }, [todayKey]);

  const lastDate = isRange ? end : start;
  const rangeError =
    !editing && start < dateKey(today)
      ? 'Choose today or a later date.'
      : lastDate < start
        ? 'The range ends before it starts.'
        : lastDate > dateKey(addDays(parseDateKey(start), MAX_RANGE_DAYS - 1))
          ? 'Choose a range of a year or less.'
          : null;
  const invalidRange = rangeError !== null;

  // Moving the start past the end takes the end along.
  const changeStart = (key: string) => {
    setStart(key);
    setEnd((current) => (current < key ? key : current));
  };
  const entry: OverrideEntry = dayTypeId
    ? { kind: 'day-type', dayTypeId, label }
    : { kind: 'no-school', label };

  const handleSave = () => {
    if (editing) {
      onSave([editing.date], entry);
      return;
    }
    const dates = datesBetween(start, lastDate);
    const existing = overrides.filter((o) => dates.includes(o.date)).length;
    if (existing === 0) {
      onSave(dates, entry);
      return;
    }
    Alert.alert('Replace Dates', `Replace ${existing} existing date(s)?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Replace', style: 'destructive', onPress: () => onSave(dates, entry) },
    ]);
  };

  const pick = (setter: (key: string) => void) => (_event: unknown, selected: Date) => setter(dateKey(selected));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.content}>
          <Text style={styles.title}>{editing ? 'Edit Date' : 'Add Date'}</Text>
          <ScrollView bounces={false}>
            {!editing && (
              <View style={styles.segment}>
                {[false, true].map((range) => (
                  <TouchableOpacity
                    key={String(range)}
                    style={[styles.segmentOption, isRange === range && styles.segmentSelected]}
                    onPress={() => setIsRange(range)}
                    accessibilityState={{ selected: isRange === range }}
                  >
                    <Text style={[styles.segmentText, isRange === range && styles.segmentTextSelected]}>
                      {range ? 'Date range' : 'One date'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <View style={styles.row}>
              <Text style={styles.rowLabel}>{isRange ? 'From' : 'Date'}</Text>
              {editing ? (
                <Text style={styles.rowValue}>{formatDateKey(editing.date)}</Text>
              ) : (
                <DateTimePicker
                  testID="override-start"
                  value={parseDateKey(start)}
                  mode="date"
                  display="compact"
                  onValueChange={pick(changeStart)}
                  // Past dates leave the Upcoming list at once, so they cannot be added.
                  minimumDate={parseDateKey(dateKey(today))}
                  accentColor={colors.primary}
                />
              )}
            </View>
            {isRange && (
              <View style={styles.row}>
                <Text style={styles.rowLabel}>Through</Text>
                <DateTimePicker
                  testID="override-end"
                  value={parseDateKey(end)}
                  mode="date"
                  display="compact"
                  onValueChange={pick(setEnd)}
                  minimumDate={parseDateKey(start)}
                  accentColor={colors.primary}
                />
              </View>
            )}
            {rangeError && <Text style={styles.error}>{rangeError}</Text>}

            <Text style={styles.sectionLabel}>Bells</Text>
            {[{ id: null, name: 'No school' }, ...dayTypes].map((option) => {
              const selected = dayTypeId === option.id;
              return (
                <TouchableOpacity
                  key={option.id ?? 'no-school'}
                  style={styles.option}
                  onPress={() => setDayTypeId(option.id)}
                  accessibilityState={{ selected }}
                >
                  <Text style={[styles.optionText, selected && styles.optionSelected]}>{option.name}</Text>
                  {selected && <Ionicons name="checkmark-circle" size={22} color={colors.primary} />}
                </TouchableOpacity>
              );
            })}

            <TextInput
              style={styles.input}
              value={label}
              onChangeText={setLabel}
              placeholder="Label (optional)"
              placeholderTextColor={colors.textTertiary}
              accessibilityLabel="Label"
            />
          </ScrollView>

          <View style={styles.buttons}>
            {editing && (
              <TouchableOpacity style={[styles.button, styles.deleteButton]} onPress={() => onDelete(editing.date)}>
                <Text style={styles.deleteText}>Delete</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.button} onPress={onCancel}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.button}
              onPress={handleSave}
              disabled={invalidRange}
              accessibilityState={{ disabled: invalidRange }}
            >
              <Text style={[styles.saveText, invalidRange && styles.disabledText]}>Save</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function formatDateKey(key: string): string {
  return parseDateKey(key).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  content: {
    maxHeight: '85%',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
  },
  title: {
    fontSize: fontSize.xl,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.md,
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSecondary,
    borderRadius: borderRadius.sm,
    padding: 2,
    marginBottom: spacing.md,
  },
  segmentOption: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.sm,
  },
  segmentSelected: {
    backgroundColor: colors.surface,
  },
  segmentText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  segmentTextSelected: {
    color: colors.text,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
  },
  rowLabel: {
    fontSize: fontSize.md,
    color: colors.text,
  },
  rowValue: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
  },
  error: {
    color: colors.danger,
    fontSize: fontSize.sm,
  },
  sectionLabel: {
    fontSize: fontSize.xs,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: spacing.md,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  optionText: {
    fontSize: fontSize.md,
    color: colors.text,
  },
  optionSelected: {
    color: colors.primary,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.sm,
    padding: spacing.sm,
    fontSize: fontSize.md,
    color: colors.text,
    marginTop: spacing.md,
  },
  buttons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  button: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  deleteButton: {
    marginRight: 'auto',
  },
  deleteText: {
    fontSize: fontSize.md,
    color: colors.danger,
  },
  cancelText: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
  },
  saveText: {
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.primary,
  },
  disabledText: {
    color: colors.textTertiary,
  },
});
