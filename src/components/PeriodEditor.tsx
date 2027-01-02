import { type ReactNode } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Switch,
  Alert,
  Modal,
  Platform,
} from 'react-native';
import DateTimePicker, { DateTimePickerAndroid, DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { EmptyState } from './EmptyState';
import { PeriodOptions } from './PeriodOptions';
import { endsAfterStart, extraWarningMinutesOf, formatTimeDisplay, parseTime, periodTimeIssue, toMinutes } from '../lib/time-utils';
import { selectIsPro, useProStore } from '../store/pro-store';
import { colors, spacing, borderRadius, fontSize } from '../theme';
import type { NewPeriod } from '../store/schedule-store';
import type { Period } from '../types';

const LAST_MINUTE = 23 * 60 + 59;
const DEFAULT_PERIOD_MINUTES = 50;

export interface CopySource {
  key: string;
  name: string;
  periodCount: number;
}

interface PeriodEditorProps {
  /** The weekday or day type being edited, as named in the copy confirmation. */
  name: string;
  periods: Period[];
  warningMinutes: number;
  timeBetweenPeriods: number;
  onAdd: (period: NewPeriod) => void;
  onUpdate: (periodId: string, updates: Partial<Period>) => void;
  onDelete: (periodId: string) => void;
  copySources: CopySource[];
  onCopyFrom: (key: string) => void;
  copyModalVisible: boolean;
  onCloseCopyModal: () => void;
  /** Shown above the period list. */
  header?: ReactNode;
}

/** The period list editor shared by weekdays and day types. */
export function PeriodEditor({
  name,
  periods,
  warningMinutes,
  timeBetweenPeriods,
  onAdd,
  onUpdate,
  onDelete,
  copySources,
  onCopyFrom,
  copyModalVisible,
  onCloseCopyModal,
  header,
}: PeriodEditorProps) {
  const handleAddPeriod = () => {
    const lastPeriod = periods[periods.length - 1];
    // After a period whose end slipped to AM, assume it ran the default length,
    // so the new period neither lands at night nor overlaps it.
    const lastEnd = !lastPeriod
      ? null
      : endsAfterStart(lastPeriod.startTime, lastPeriod.endTime)
        ? toMinutes(lastPeriod.endTime)
        : toMinutes(lastPeriod.startTime) + DEFAULT_PERIOD_MINUTES;
    const startMins = lastEnd === null ? 8 * 60 : lastEnd + timeBetweenPeriods;
    // Times past 23:59 would roll the bells over into the next morning.
    if (startMins > LAST_MINUTE - 1) {
      Alert.alert('No time left', 'There’s no room for another period before midnight.');
      return;
    }
    const defaultStart = `${String(Math.floor(startMins / 60)).padStart(2, '0')}:${String(startMins % 60).padStart(2, '0')}`;
    const endMins = Math.min(startMins + DEFAULT_PERIOD_MINUTES, LAST_MINUTE);
    const endTime = `${String(Math.floor(endMins / 60)).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`;

    onAdd({
      label: `Period ${periods.length + 1}`,
      startTime: defaultStart,
      endTime,
      bellAtStart: true,
      bellAtEnd: true,
      bellBeforeEnd: true,
    });
  };

  const handleDeletePeriod = (periodId: string, label: string) => {
    Alert.alert('Delete Period', `Remove "${label}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => onDelete(periodId),
      },
    ]);
  };

  const handleCopyFrom = (source: CopySource) => {
    if (source.periodCount === 0) {
      Alert.alert('Nothing to copy', `${source.name} has no periods.`);
      onCloseCopyModal();
      return;
    }

    Alert.alert(
      'Copy Schedule',
      `Replace ${name}'s periods with ${source.name}'s ${source.periodCount} period(s)?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Copy',
          onPress: () => {
            onCopyFrom(source.key);
            onCloseCopyModal();
          },
        },
      ],
    );
  };

  return (
    <>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        {header}

        <Text style={styles.sectionTitle}>
          Periods ({periods.length})
        </Text>

        {periods.length === 0 && (
          <EmptyState
            icon="add-circle-outline"
            title="No periods yet"
            subtitle="Tap the button below to add your first period"
          />
        )}

        {periods.map((period) => (
          <View key={period.id} style={styles.periodCard}>
            <View style={styles.periodHeader}>
              <TextInput
                style={styles.periodLabel}
                value={period.label}
                onChangeText={(text) => onUpdate(period.id, { label: text })}
                placeholder="Period name"
                placeholderTextColor={colors.textTertiary}
              />
              <TouchableOpacity
                onPress={() => handleDeletePeriod(period.id, period.label)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close-circle" size={22} color={colors.danger} />
              </TouchableOpacity>
            </View>

            <View style={styles.timeRow}>
              <View style={styles.timeField}>
                <Text style={styles.timeLabel}>Start</Text>
                <TimeInput
                  value={period.startTime}
                  onChange={(time) => onUpdate(period.id, { startTime: time })}
                />
              </View>
              <Ionicons
                name="arrow-forward"
                size={16}
                color={colors.textTertiary}
                style={styles.timeArrow}
              />
              <View style={styles.timeField}>
                <Text style={styles.timeLabel}>End</Text>
                <TimeInput
                  value={period.endTime}
                  onChange={(time) => onUpdate(period.id, { endTime: time })}
                />
              </View>
            </View>

            <PeriodTimeWarning period={period} warningMinutes={warningMinutes} />

            <View style={styles.bellSection}>
              <BellToggle
                label="Bell at start"
                value={period.bellAtStart}
                onChange={(val) => onUpdate(period.id, { bellAtStart: val })}
              />
              <BellToggle
                label="Warning before end"
                value={period.bellBeforeEnd}
                onChange={(val) => onUpdate(period.id, { bellBeforeEnd: val })}
              />
              <BellToggle
                label="Bell at end"
                value={period.bellAtEnd}
                onChange={(val) => onUpdate(period.id, { bellAtEnd: val })}
              />
            </View>

            <PeriodOptions period={period} onUpdate={(updates) => onUpdate(period.id, updates)} />
          </View>
        ))}

        <TouchableOpacity style={styles.addButton} onPress={handleAddPeriod} activeOpacity={0.7}>
          <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
          <Text style={styles.addButtonText}>Add Period</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={copyModalVisible} transparent animationType="fade" onRequestClose={onCloseCopyModal}>
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={onCloseCopyModal}
        >
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Copy from...</Text>
            <ScrollView bounces={false}>
              {copySources.map((source) => (
                <TouchableOpacity
                  key={source.key}
                  style={styles.copyOption}
                  onPress={() => handleCopyFrom(source)}
                >
                  <Text style={styles.copyOptionText}>{source.name}</Text>
                  <Text style={styles.copyOptionMeta}>
                    {source.periodCount === 0
                      ? 'No periods'
                      : `${source.periodCount} period${source.periodCount === 1 ? '' : 's'}`}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

function BellToggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <View style={styles.bellRow}>
      <View style={styles.bellInfo}>
        <Ionicons
          name={value ? 'notifications' : 'notifications-off-outline'}
          size={16}
          color={value ? colors.primary : colors.textTertiary}
        />
        <Text style={styles.bellLabel}>{label}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: colors.primaryLight }}
        thumbColor={colors.white}
      />
    </View>
  );
}

function timeWarning(period: Period, warningMinutes: number): string | null {
  const issue = periodTimeIssue(period, warningMinutes);
  if (!issue) return null;
  if (issue.kind === 'nightBell') {
    return `A bell rings at ${formatTimeDisplay(issue.time)}, in the middle of the night. Double-check AM or PM.`;
  }
  const times = `Ends at ${formatTimeDisplay(period.endTime)}, at or before its start at ${formatTimeDisplay(period.startTime)}. Double-check AM or PM.`;
  const warnings = (period.bellBeforeEnd ? 1 : 0) + (extraWarningMinutesOf(period) !== undefined ? 1 : 0);
  const dropped =
    period.bellAtEnd && warnings > 0
      ? 'end and warning bells'
      : period.bellAtEnd
        ? 'end bell'
        : warnings > 1
          ? 'warning bells'
          : warnings === 1
            ? 'warning bell'
            : null;
  if (!dropped) return times;
  return period.bellAtStart
    ? `${times} The start bell still rings, but its ${dropped} won't until this is fixed.`
    : `${times} Its ${dropped} won't ring until this is fixed.`;
}

function PeriodTimeWarning({ period, warningMinutes }: { period: Period; warningMinutes: number }) {
  // Without Pro a stored extra warning doesn't ring, so it can't be the problem.
  const isPro = useProStore(selectIsPro);
  const warning = timeWarning(isPro ? period : { ...period, extraWarningMinutes: undefined }, warningMinutes);
  if (!warning) return null;
  return (
    <View style={styles.timeWarning}>
      <Ionicons name="warning-outline" size={16} color={colors.danger} />
      <Text style={styles.timeWarningText}>{warning}</Text>
    </View>
  );
}

function timeToDate(time: string): Date {
  const { hours, minutes } = parseTime(time);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date;
}

function TimeInput({ value, onChange }: { value: string; onChange: (time: string) => void }) {
  const setTime = (selected: Date) => {
    const h = String(selected.getHours()).padStart(2, '0');
    const m = String(selected.getMinutes()).padStart(2, '0');
    onChange(`${h}:${m}`);
  };
  const handleChange = (_event: DateTimePickerEvent, selected?: Date) => {
    if (selected) setTime(selected);
  };

  // On Android the component is a dialog that opens as soon as it renders, so
  // show the time as a button and open the dialog on tap.
  if (Platform.OS === 'android') {
    return (
      <TouchableOpacity
        style={styles.timeButton}
        onPress={() =>
          DateTimePickerAndroid.open({
            value: timeToDate(value),
            mode: 'time',
            onValueChange: (_event, selected) => setTime(selected),
          })
        }
      >
        <Text style={styles.timeButtonText}>{formatTimeDisplay(value)}</Text>
      </TouchableOpacity>
    );
  }

  return (
    <DateTimePicker
      value={timeToDate(value)}
      mode="time"
      display="compact"
      onChange={handleChange}
      accentColor={colors.primary}
      style={styles.timePicker}
    />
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
  sectionTitle: {
    fontSize: fontSize.xs,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: spacing.sm,
  },
  periodCard: {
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
  periodHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  periodLabel: {
    flex: 1,
    fontSize: fontSize.lg,
    fontWeight: '600',
    color: colors.text,
    padding: 0,
    marginRight: spacing.sm,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  timeField: {
    flex: 1,
  },
  timeLabel: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
    fontWeight: '500',
  },
  timeWarning: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    backgroundColor: colors.dangerLight,
    borderRadius: borderRadius.sm,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  timeWarningText: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.danger,
  },
  timePicker: {
    alignSelf: 'flex-start',
  },
  timeButton: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surfaceSecondary,
    borderRadius: borderRadius.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  timeButtonText: {
    fontSize: fontSize.md,
    color: colors.primary,
    fontWeight: '600',
  },
  timeArrow: {
    marginHorizontal: spacing.sm,
    marginTop: spacing.md,
  },
  bellSection: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  bellRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  bellInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  bellLabel: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: borderRadius.md,
    borderStyle: 'dashed',
    marginTop: spacing.sm,
  },
  addButtonText: {
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.primary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalContent: {
    maxHeight: '80%',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
  },
  modalTitle: {
    fontSize: fontSize.xl,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.md,
  },
  copyOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  copyOptionText: {
    fontSize: fontSize.md,
    color: colors.text,
    fontWeight: '500',
  },
  copyOptionMeta: {
    fontSize: fontSize.sm,
    color: colors.textTertiary,
  },
});
