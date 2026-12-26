import { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Modal,
} from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useScheduleStore } from '../../src/store/schedule-store';
import { useSettingsStore } from '../../src/store/settings-store';
import { isProNow, useProGate } from '../../src/components/ProLock';
import { PeriodEditor, type CopySource } from '../../src/components/PeriodEditor';
import { colors, spacing, borderRadius, fontSize } from '../../src/theme';
import type { ChoiceWeekday } from '../../src/types';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function isChoiceWeekday(day: number): day is ChoiceWeekday {
  return day >= 1 && day <= 5;
}

export default function DayEditorScreen() {
  const { dayOfWeek: dayParam } = useLocalSearchParams<{ dayOfWeek: string }>();
  const dayOfWeek = Math.max(0, Math.min(6, parseInt(dayParam ?? '1', 10) || 0));
  const {
    days,
    dayTypes,
    weekdayChoices,
    addPeriod,
    updatePeriod,
    deletePeriod,
    copyInto,
    setWeekdayChoice,
  } = useScheduleStore();
  const { timeBetweenPeriods, warningMinutes } = useSettingsStore();
  const { isPro } = useProGate();
  const [showCopyModal, setShowCopyModal] = useState(false);
  const [showUsesModal, setShowUsesModal] = useState(false);

  const periods = days.find((d) => d.dayOfWeek === dayOfWeek)?.periods ?? [];
  const canUseDayType = isPro && isChoiceWeekday(dayOfWeek);
  useEffect(() => {
    if (!canUseDayType) setShowUsesModal(false);
  }, [canUseDayType]);
  const usedType = canUseDayType
    ? dayTypes.find((t) => t.id === weekdayChoices[dayOfWeek as ChoiceWeekday])
    : undefined;

  const copySources: CopySource[] = [
    ...DAY_NAMES.flatMap((name, i) =>
      i === dayOfWeek
        ? []
        : [{ key: `day:${i}`, name, periodCount: days.find((d) => d.dayOfWeek === i)?.periods.length ?? 0 }],
    ),
    ...(isPro
      ? dayTypes.map((t) => ({ key: `type:${t.id}`, name: t.name, periodCount: t.periods.length }))
      : []),
  ];

  const handleCopyFrom = (key: string) => {
    const sep = key.indexOf(':');
    const kind = key.slice(0, sep);
    const ref = key.slice(sep + 1);
    if (kind === 'type' && !isProNow()) return;
    copyInto(
      { kind: 'weekday', dayOfWeek },
      kind === 'day' ? { kind: 'weekday', dayOfWeek: Number(ref) } : { kind: 'day-type', id: ref },
    );
  };

  const chooseDayType = (dayTypeId: string | null) => {
    if (isChoiceWeekday(dayOfWeek) && isProNow()) setWeekdayChoice(dayOfWeek, dayTypeId);
    setShowUsesModal(false);
  };

  const header = canUseDayType ? (
    <>
      <View style={styles.usesCard}>
        <TouchableOpacity style={styles.usesRow} onPress={() => setShowUsesModal(true)} activeOpacity={0.6}>
          <Text style={styles.usesLabel}>Uses</Text>
          <View style={styles.usesValue}>
            <Text style={styles.usesValueText}>{usedType ? usedType.name : 'Its own periods'}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
          </View>
        </TouchableOpacity>
      </View>
      {usedType && (
        <Text style={styles.notInUse}>
          Not in use while {DAY_NAMES[dayOfWeek]} uses “{usedType.name}”.
        </Text>
      )}
    </>
  ) : undefined;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Stack.Screen
        options={{
          headerTitle: DAY_NAMES[dayOfWeek],
          headerBackTitle: 'Schedule',
          headerTintColor: colors.primary,
          headerRight: () => (
            <TouchableOpacity onPress={() => setShowCopyModal(true)} style={{ padding: 4 }}>
              <Ionicons name="copy-outline" size={22} color={colors.primary} />
            </TouchableOpacity>
          ),
        }}
      />

      <PeriodEditor
        name={DAY_NAMES[dayOfWeek]}
        periods={periods}
        warningMinutes={warningMinutes}
        timeBetweenPeriods={timeBetweenPeriods}
        onAdd={(period) => addPeriod(dayOfWeek, period)}
        onUpdate={(periodId, updates) => updatePeriod(dayOfWeek, periodId, updates)}
        onDelete={(periodId) => deletePeriod(dayOfWeek, periodId)}
        copySources={copySources}
        onCopyFrom={handleCopyFrom}
        copyModalVisible={showCopyModal}
        onCloseCopyModal={() => setShowCopyModal(false)}
        header={header}
      />

      <Modal visible={showUsesModal} transparent animationType="fade" onRequestClose={() => setShowUsesModal(false)}>
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowUsesModal(false)}
        >
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>{DAY_NAMES[dayOfWeek]} uses</Text>
            <ScrollView bounces={false}>
              {[{ id: null, name: 'Its own periods' }, ...dayTypes].map((option) => {
                const selected = (usedType?.id ?? null) === option.id;
                return (
                  <TouchableOpacity
                    key={option.id ?? 'own'}
                    style={styles.option}
                    onPress={() => chooseDayType(option.id)}
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.optionText, selected && styles.optionSelected]}>{option.name}</Text>
                    {selected && <Ionicons name="checkmark-circle" size={22} color={colors.primary} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  usesCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    marginBottom: spacing.sm,
  },
  usesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
  },
  usesLabel: {
    fontSize: fontSize.md,
    fontWeight: '500',
    color: colors.text,
  },
  usesValue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  usesValueText: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
  },
  notInUse: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginBottom: spacing.md,
    marginLeft: spacing.xs,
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
});
