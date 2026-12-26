import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useScheduleStore } from '../../src/store/schedule-store';
import { useSettingsStore } from '../../src/store/settings-store';
import { PeriodEditor, type CopySource } from '../../src/components/PeriodEditor';
import { isProNow, isProOffered, useProGate } from '../../src/components/ProLock';
import { DayTypeNameModal } from '../../src/components/DayTypeNameModal';
import { EmptyState } from '../../src/components/EmptyState';
import { colors, spacing, borderRadius, fontSize } from '../../src/theme';

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

export default function DayTypeEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const {
    days,
    dayTypes,
    weekdayChoices,
    overrides,
    renameDayType,
    deleteDayType,
    addDayTypePeriod,
    updateDayTypePeriod,
    deleteDayTypePeriod,
    copyInto,
  } = useScheduleStore();
  const { timeBetweenPeriods, warningMinutes } = useSettingsStore();
  const { isPro } = useProGate();
  const [showCopyModal, setShowCopyModal] = useState(false);
  const [showRename, setShowRename] = useState(false);

  const dayType = dayTypes.find((t) => t.id === id);

  // Pro is not offered on Android; a stale link lands on the home screen instead.
  if (dayType && !isPro && !isProOffered()) return <Redirect href="/" />;

  // Reached without Pro (a refund while open, or a stale link): nothing to edit.
  if (dayType && !isPro) {
    return (
      <View style={styles.flex}>
        <Stack.Screen options={{ headerTitle: dayType.name, headerRight: () => null }} />
        <EmptyState
          icon="lock-closed-outline"
          title="Requires CourseBell Pro"
          subtitle="Unlock Pro to edit day types."
        />
        <TouchableOpacity style={styles.unlockButton} onPress={() => router.push('/pro')}>
          <Text style={styles.unlockText}>Unlock Pro</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!dayType) {
    return (
      <View style={styles.flex}>
        <Stack.Screen options={{ headerTitle: 'Day Type' }} />
        <EmptyState icon="albums-outline" title="Day type not found" subtitle="It may have been deleted." />
      </View>
    );
  }

  const copySources: CopySource[] = [
    ...WEEKDAY_NAMES.map((name, i) => ({
      key: `day:${i + 1}`,
      name,
      periodCount: days.find((d) => d.dayOfWeek === i + 1)?.periods.length ?? 0,
    })),
    ...dayTypes
      .filter((t) => t.id !== dayType.id)
      .map((t) => ({ key: `type:${t.id}`, name: t.name, periodCount: t.periods.length })),
  ];

  const handleCopyFrom = (key: string) => {
    if (!isProNow()) return;
    const sep = key.indexOf(':');
    const kind = key.slice(0, sep);
    const ref = key.slice(sep + 1);
    copyInto(
      { kind: 'day-type', id: dayType.id },
      kind === 'day' ? { kind: 'weekday', dayOfWeek: Number(ref) } : { kind: 'day-type', id: ref },
    );
  };

  const handleDelete = () => {
    const weekdayCount = Object.values(weekdayChoices).filter((typeId) => typeId === dayType.id).length;
    const dateCount = overrides.filter((o) => o.dayTypeId === dayType.id).length;
    const message = weekdayCount + dateCount > 0
      ? `“${dayType.name}” is used on ${weekdayCount} weekday(s) and ${dateCount} date(s). They will go back to their normal schedule.`
      : `Delete “${dayType.name}”?`;
    Alert.alert('Delete Day Type', message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (!isProNow()) return;
          await deleteDayType(dayType.id);
          router.back();
        },
      },
    ]);
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Stack.Screen
        options={{
          headerTitle: dayType.name,
          headerBackTitle: 'Schedule',
          headerTintColor: colors.primary,
          headerRight: () => (
            <View style={styles.headerButtons}>
              <TouchableOpacity onPress={() => setShowRename(true)} style={styles.headerButton} accessibilityLabel="Rename">
                <Ionicons name="pencil-outline" size={22} color={colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setShowCopyModal(true)} style={styles.headerButton} accessibilityLabel="Copy from">
                <Ionicons name="copy-outline" size={22} color={colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity onPress={handleDelete} style={styles.headerButton} accessibilityLabel="Delete">
                <Ionicons name="trash-outline" size={22} color={colors.danger} />
              </TouchableOpacity>
            </View>
          ),
        }}
      />

      <PeriodEditor
        name={dayType.name}
        periods={dayType.periods}
        warningMinutes={warningMinutes}
        timeBetweenPeriods={timeBetweenPeriods}
        onAdd={(period) => addDayTypePeriod(dayType.id, period)}
        onUpdate={(periodId, updates) => updateDayTypePeriod(dayType.id, periodId, updates)}
        onDelete={(periodId) => isProNow() && deleteDayTypePeriod(dayType.id, periodId)}
        copySources={copySources}
        onCopyFrom={handleCopyFrom}
        copyModalVisible={showCopyModal}
        onCloseCopyModal={() => setShowCopyModal(false)}
      />

      <DayTypeNameModal
        visible={showRename}
        title="Rename Day Type"
        initialName={dayType.name}
        dayTypes={dayTypes}
        exceptId={dayType.id}
        onSave={async (name) => {
          await renameDayType(dayType.id, name);
          setShowRename(false);
        }}
        onCancel={() => setShowRename(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerButtons: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  headerButton: {
    padding: 4,
  },
  unlockButton: {
    alignSelf: 'center',
    backgroundColor: colors.primary,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  unlockText: {
    color: colors.white,
    fontSize: fontSize.md,
    fontWeight: '600',
  },
});
