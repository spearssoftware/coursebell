import { useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch, Alert, Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import { useAudioPlayer } from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSettingsStore } from '../../src/store/settings-store';
import { selectIsPro, useProStore } from '../../src/store/pro-store';
import { requestNotificationPermissions } from '../../src/lib/bell-engine';
import { HOLIDAYS_NOTICE } from '../../src/lib/acknowledgements';
import { colors, spacing, borderRadius, fontSize } from '../../src/theme';
import { SOUND_ASSETS } from '../../src/lib/sound-catalog';
import { isProNow, isProOffered, LockBadge } from '../../src/components/ProLock';
import { BELL_SOUND_CATEGORIES, BELL_SOUND_LABELS, DEFAULT_BELL_SOUNDS, isProSound } from '../../src/types';
import type { BellSound, BellSounds } from '../../src/types';

const PRIVACY_POLICY_URL = 'https://coursebell.app/privacy/';

// A link, not the in-app rating pop-up: the stores may silently not show that
// one, which would leave the row doing nothing.
const APP_STORE_REVIEW_URL = 'https://apps.apple.com/app/id6759270803?action=write-review';
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=app.coursebell';

function SoundPicker({
  selected,
  fallback,
  isPro,
  onSelect,
}: {
  selected: BellSound;
  /** What rings in place of a Pro choice without Pro. */
  fallback: BellSound;
  isPro: boolean;
  onSelect: (id: BellSound) => void;
}) {
  // Android never offers Pro, so it has nothing to say about unlocking it again.
  const ringsFallback = !isPro && isProSound(selected) && isProOffered();
  // Android, where Pro is not offered, lists only the free sounds.
  const categories = isPro || isProOffered()
    ? BELL_SOUND_CATEGORIES
    : BELL_SOUND_CATEGORIES
      .map((category) => ({ ...category, sounds: category.sounds.filter((id) => !isProSound(id)) }))
      .filter((category) => category.sounds.length > 0);
  return (
    <>
      <View style={styles.card}>
        {categories.map((category, groupIndex) => (
          <View key={category.title}>
            <Text style={[styles.soundGroup, groupIndex > 0 && styles.rowBorderTop]} accessibilityRole="header">
              {category.title}
            </Text>
            {category.sounds.map((id) => {
              const isSelected = selected === id;
              const locked = !isPro && isProSound(id);
              return (
                <TouchableOpacity
                  key={id}
                  style={[styles.soundRow, styles.rowBorderTop]}
                  onPress={() => onSelect(id)}
                  activeOpacity={0.6}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text style={[styles.soundLabel, locked && styles.lockedSound, isSelected && styles.selectedSound]}>
                    {BELL_SOUND_LABELS[id]}
                  </Text>
                  <View style={styles.rowContent}>
                    {locked && <LockBadge />}
                    {isSelected && <Ionicons name="checkmark-circle" size={22} color={colors.primary} />}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>
      {ringsFallback && (
        <Text style={[styles.hint, styles.fallbackHint]}>
          {BELL_SOUND_LABELS[fallback]} rings instead of {BELL_SOUND_LABELS[selected]} until Pro is unlocked again.
        </Text>
      )}
    </>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const {
    bellSounds,
    warningMinutes,
    timeBetweenPeriods,
    notificationsEnabled,
    setBellSound,
    setWarningMinutes,
    setTimeBetweenPeriods,
    setNotificationsEnabled,
  } = useSettingsStore();

  const isPro = useProStore(selectIsPro);
  const player = useAudioPlayer(null);

  // Best effort: a preview that can't play must not stop the choice.
  const previewSound = useCallback((id: BellSound) => {
    try {
      player.replace(SOUND_ASSETS[id]);
      player.play();
    } catch (e) {
      console.warn('Failed to preview a sound', e);
    }
  }, [player]);

  // A locked sound still plays, then opens the Pro screen instead of being chosen.
  const handleSelectSound = useCallback((bellType: keyof BellSounds, id: BellSound) => {
    previewSound(id);
    if (isProSound(id) && !isProNow()) {
      if (isProOffered()) router.push('/pro');
      return;
    }
    setBellSound(bellType, id);
  }, [setBellSound, previewSound, router]);

  const handleToggleNotifications = async (value: boolean) => {
    if (value) {
      const granted = await requestNotificationPermissions();
      if (!granted) {
        Alert.alert(
          'Notifications Disabled',
          'Enable notifications in your device Settings to receive bell alerts.',
        );
        return;
      }
    }
    setNotificationsEnabled(value);
  };

  const handleOpenPrivacyPolicy = () => {
    Linking.openURL(PRIVACY_POLICY_URL).catch(() =>
      Alert.alert('Could Not Open Link', `Read the privacy policy at ${PRIVACY_POLICY_URL}`),
    );
  };

  const handleRate = () => {
    const url = Platform.OS === 'android' ? PLAY_STORE_URL : APP_STORE_REVIEW_URL;
    Linking.openURL(url).catch(() =>
      Alert.alert('Could Not Open Link', `Rate CourseBell at ${url}`),
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {isProOffered() && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Pro</Text>
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.row}
              onPress={() => router.push('/pro')}
              activeOpacity={0.6}
            >
              <View style={styles.rowContent}>
                <Ionicons name="star-outline" size={20} color={colors.text} />
                <Text style={styles.rowLabel}>CourseBell Pro</Text>
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.versionText}>{isPro ? 'Unlocked' : 'Unlock'}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
              </View>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Notifications</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowContent}>
              <Ionicons name="notifications-outline" size={20} color={colors.text} />
              <Text style={styles.rowLabel}>Bell Notifications</Text>
            </View>
            <Switch
              value={notificationsEnabled}
              onValueChange={handleToggleNotifications}
              trackColor={{ false: colors.border, true: colors.primaryLight }}
              thumbColor={colors.white}
            />
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Warning Bell</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowContent}>
              <Ionicons name="timer-outline" size={20} color={colors.text} />
              <Text style={styles.rowLabel}>Minutes before end</Text>
            </View>
            <View style={styles.stepper}>
              <TouchableOpacity
                style={styles.stepperBtn}
                onPress={() => {
                  if (warningMinutes > 1) setWarningMinutes(warningMinutes - 1);
                }}
              >
                <Ionicons name="remove" size={18} color={colors.primary} />
              </TouchableOpacity>
              <Text style={styles.stepperValue}>{warningMinutes}</Text>
              <TouchableOpacity
                style={styles.stepperBtn}
                onPress={() => {
                  if (warningMinutes < 15) setWarningMinutes(warningMinutes + 1);
                }}
              >
                <Ionicons name="add" size={18} color={colors.primary} />
              </TouchableOpacity>
            </View>
          </View>
        </View>
        <Text style={styles.hint}>
          Periods with "warning before end" enabled will ring {warningMinutes} minute{warningMinutes === 1 ? '' : 's'} before they end.
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Time Between Periods</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowContent}>
              <Ionicons name="swap-horizontal-outline" size={20} color={colors.text} />
              <Text style={styles.rowLabel}>Minutes between periods</Text>
            </View>
            <View style={styles.stepper}>
              <TouchableOpacity
                style={styles.stepperBtn}
                onPress={() => {
                  if (timeBetweenPeriods > 0) setTimeBetweenPeriods(timeBetweenPeriods - 1);
                }}
              >
                <Ionicons name="remove" size={18} color={colors.primary} />
              </TouchableOpacity>
              <Text style={styles.stepperValue}>{timeBetweenPeriods}</Text>
              <TouchableOpacity
                style={styles.stepperBtn}
                onPress={() => {
                  if (timeBetweenPeriods < 30) setTimeBetweenPeriods(timeBetweenPeriods + 1);
                }}
              >
                <Ionicons name="add" size={18} color={colors.primary} />
              </TouchableOpacity>
            </View>
          </View>
        </View>
        <Text style={styles.hint}>
          When adding a new period, {timeBetweenPeriods === 0 ? 'it will start immediately after the previous period ends' : `${timeBetweenPeriods} minute${timeBetweenPeriods === 1 ? '' : 's'} will be added between the end of the last period and the start of the next`}.
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle} accessibilityRole="header">Period Start Sound</Text>
        <SoundPicker
          selected={bellSounds.start}
          fallback={DEFAULT_BELL_SOUNDS.start}
          isPro={isPro}
          onSelect={(id) => handleSelectSound('start', id)}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle} accessibilityRole="header">Warning Sound</Text>
        <SoundPicker
          selected={bellSounds.warning}
          fallback={DEFAULT_BELL_SOUNDS.warning}
          isPro={isPro}
          onSelect={(id) => handleSelectSound('warning', id)}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle} accessibilityRole="header">Period End Sound</Text>
        <SoundPicker
          selected={bellSounds.end}
          fallback={DEFAULT_BELL_SOUNDS.end}
          isPro={isPro}
          onSelect={(id) => handleSelectSound('end', id)}
        />
        <Text style={styles.hint}>
          Tap any sound to preview it.
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Data</Text>
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push('/history')}
            activeOpacity={0.6}
          >
            <View style={styles.rowContent}>
              <Ionicons name="time-outline" size={20} color={colors.text} />
              <Text style={styles.rowLabel}>Schedule History</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>About</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>CourseBell</Text>
            <Text style={styles.versionText}>v{Constants.expoConfig?.version ?? '—'}</Text>
          </View>
          <TouchableOpacity
            style={[styles.row, styles.rowDivider]}
            onPress={handleRate}
            activeOpacity={0.6}
            accessibilityRole="link"
          >
            <Text style={styles.rowLabel}>Rate CourseBell</Text>
            <Ionicons name="open-outline" size={16} color={colors.textTertiary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.row, styles.rowDivider]}
            onPress={handleOpenPrivacyPolicy}
            activeOpacity={0.6}
            accessibilityRole="link"
          >
            <Text style={styles.rowLabel}>Privacy Policy</Text>
            <Ionicons name="open-outline" size={16} color={colors.textTertiary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.row, styles.rowDivider]}
            onPress={() => Alert.alert('Acknowledgements', HOLIDAYS_NOTICE)}
            activeOpacity={0.6}
          >
            <Text style={styles.rowLabel}>Acknowledgements</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        </View>
      </View>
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
  section: {
    marginBottom: spacing.lg,
  },
  sectionTitle: {
    fontSize: fontSize.xs,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  rowContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rowLabel: {
    fontSize: fontSize.md,
    color: colors.text,
    fontWeight: '500',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stepperBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    fontSize: fontSize.lg,
    fontWeight: '700',
    color: colors.primary,
    minWidth: 24,
    textAlign: 'center',
  },
  hint: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginTop: spacing.sm,
    marginLeft: spacing.xs,
  },
  soundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  rowBorderTop: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  soundGroup: {
    fontSize: fontSize.xs,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  lockedSound: {
    color: colors.textSecondary,
  },
  fallbackHint: {
    color: colors.textSecondary,
  },
  soundLabel: {
    fontSize: fontSize.md,
    color: colors.text,
  },
  selectedSound: {
    color: colors.primary,
    fontWeight: '600',
  },
  versionText: {
    fontSize: fontSize.sm,
    color: colors.textTertiary,
  },
});
