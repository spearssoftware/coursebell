import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, ScrollView } from 'react-native';
import { useAudioPlayer } from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import { isProNow, isProOffered, LockBadge, useProGate } from './ProLock';
import { SOUND_ASSETS } from '../lib/sound-catalog';
import { extraWarningMinutesOf, MAX_EXTRA_WARNING } from '../lib/time-utils';
import { colors, spacing, borderRadius, fontSize, periodColours, PERIOD_COLOUR_NAMES } from '../theme';
import { BELL_SOUND_CATEGORIES, BELL_SOUND_LABELS, PERIOD_COLOURS, isBellSound } from '../types';
import type { BellSound, Period, PeriodColour } from '../types';

interface PeriodOptionsProps {
  period: Period;
  onUpdate: (updates: Partial<Period>) => void;
}

/**
 * A period's Pro options: its own sound, an extra warning and a colour. Free
 * users see one locked row that opens the Pro screen, or nothing on Android,
 * where Pro is not offered.
 */
export function PeriodOptions({ period, onUpdate }: PeriodOptionsProps) {
  const { isPro, requirePro } = useProGate();
  const [pickingSound, setPickingSound] = useState(false);

  // Close the picker on a refund, so buying again doesn't bring it back unasked.
  useEffect(() => {
    if (!isPro) setPickingSound(false);
  }, [isPro]);

  if (!isPro) {
    if (!isProOffered()) return null;
    return (
      <View style={styles.section}>
        <TouchableOpacity
          style={styles.row}
          onPress={() => requirePro(() => {})}
          activeOpacity={0.6}
          accessibilityRole="button"
        >
          <Text style={[styles.rowLabel, styles.lockedText]}>Pro options</Text>
          <LockBadge />
        </TouchableOpacity>
      </View>
    );
  }

  // A refund can land while the editor is open.
  const update = (updates: Partial<Period>) => {
    if (isProNow()) onUpdate(updates);
  };

  // A stored value the engine would ignore shows as Default or Off.
  const sound = isBellSound(period.soundOverride) ? period.soundOverride : undefined;
  const soundName = sound ? BELL_SOUND_LABELS[sound] : 'Default';
  const extra = extraWarningMinutesOf(period) ?? 0;

  return (
    <View style={styles.section}>
      <TouchableOpacity
        style={styles.row}
        onPress={() => setPickingSound(true)}
        activeOpacity={0.6}
        accessibilityRole="button"
        accessibilityLabel={`Sound: ${soundName}`}
      >
        <Text style={styles.rowLabel}>Sound</Text>
        <View style={styles.rowValue}>
          <Text style={styles.valueText}>{soundName}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
        </View>
      </TouchableOpacity>

      <View style={styles.row}>
        <Text style={styles.rowLabel}>Extra warning</Text>
        <View style={styles.stepper}>
          <TouchableOpacity
            style={styles.stepperBtn}
            onPress={() => update({ extraWarningMinutes: extra > 1 ? extra - 1 : undefined })}
            disabled={extra === 0}
            accessibilityRole="button"
            accessibilityLabel="Shorter extra warning"
          >
            <Ionicons name="remove" size={18} color={extra === 0 ? colors.textTertiary : colors.primary} />
          </TouchableOpacity>
          <Text style={styles.stepperValue}>{extra === 0 ? 'Off' : `${extra} min`}</Text>
          <TouchableOpacity
            style={styles.stepperBtn}
            onPress={() => update({ extraWarningMinutes: Math.min(extra + 1, MAX_EXTRA_WARNING) })}
            disabled={extra >= MAX_EXTRA_WARNING}
            accessibilityRole="button"
            accessibilityLabel="Longer extra warning"
          >
            <Ionicons name="add" size={18} color={extra >= MAX_EXTRA_WARNING ? colors.textTertiary : colors.primary} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.colourRow}>
        <Text style={styles.rowLabel}>Colour</Text>
        <View style={styles.swatches}>
          <ColourChoice
            label="None"
            selected={period.colour === undefined}
            onPress={() => update({ colour: undefined })}
          />
          {PERIOD_COLOURS.map((c) => (
            <ColourChoice
              key={c}
              colour={c}
              label={PERIOD_COLOUR_NAMES[c]}
              selected={period.colour === c}
              onPress={() => update({ colour: c })}
            />
          ))}
        </View>
      </View>

      {pickingSound && (
        <SoundPickerModal
          selected={sound}
          onSelect={(id) => update({ soundOverride: id })}
          onClose={() => setPickingSound(false)}
        />
      )}
    </View>
  );
}

function ColourChoice({
  colour,
  label,
  selected,
  onPress,
}: {
  colour?: PeriodColour;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.swatchRing, selected && styles.swatchRingSelected]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
    >
      {colour ? (
        <View style={[styles.swatch, { backgroundColor: periodColours[colour] }]} />
      ) : (
        <Ionicons name="ban-outline" size={20} color={colors.textTertiary} />
      )}
    </TouchableOpacity>
  );
}

// Mounted only while open, so a long period list doesn't hold an audio player per card.
function SoundPickerModal({
  selected,
  onSelect,
  onClose,
}: {
  selected: BellSound | undefined;
  onSelect: (id: BellSound | undefined) => void;
  onClose: () => void;
}) {
  const player = useAudioPlayer(null);

  const choose = (id: BellSound | undefined) => {
    onSelect(id);
    if (id === undefined) return;
    player.replace(SOUND_ASSETS[id]);
    player.play();
  };

  const option = (id: BellSound | undefined, label: string) => (
    <TouchableOpacity
      key={id ?? 'default'}
      style={styles.soundOption}
      onPress={() => choose(id)}
      accessibilityRole="button"
      accessibilityState={{ selected: selected === id }}
    >
      <Text style={[styles.soundLabel, selected === id && styles.selectedSound]}>{label}</Text>
      {selected === id && <Ionicons name="checkmark-circle" size={22} color={colors.primary} />}
    </TouchableOpacity>
  );

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        {/* The backdrop is a sibling, not a parent, so VoiceOver reaches each option. */}
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <View style={styles.modalContent}>
          <Text style={styles.modalTitle}>Sound</Text>
          <Text style={styles.modalHint}>Every bell of this period uses it. Default uses the Settings sounds.</Text>
          <ScrollView bounces={false}>
            {option(undefined, 'Default')}
            {BELL_SOUND_CATEGORIES.map((category) => (
              <View key={category.title}>
                <Text style={styles.soundGroup} accessibilityRole="header">
                  {category.title}
                </Text>
                {category.sounds.map((id) => option(id, BELL_SOUND_LABELS[id]))}
              </View>
            ))}
          </ScrollView>
          <TouchableOpacity style={styles.doneButton} onPress={onClose} accessibilityRole="button">
            <Text style={styles.doneText}>Done</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  section: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
  },
  rowLabel: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  lockedText: {
    color: colors.textTertiary,
  },
  rowValue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  valueText: {
    fontSize: fontSize.sm,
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
    backgroundColor: colors.surfaceSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    minWidth: 48,
    textAlign: 'center',
    fontSize: fontSize.sm,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  colourRow: {
    gap: spacing.xs,
    paddingVertical: 2,
  },
  swatches: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  swatchRing: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchRingSelected: {
    borderColor: colors.text,
  },
  swatch: {
    width: 20,
    height: 20,
    borderRadius: 10,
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
    marginBottom: spacing.xs,
  },
  modalHint: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
  },
  soundOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  soundGroup: {
    fontSize: fontSize.xs,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  soundLabel: {
    fontSize: fontSize.md,
    color: colors.text,
  },
  selectedSound: {
    color: colors.primary,
    fontWeight: '600',
  },
  doneButton: {
    alignSelf: 'flex-end',
    marginTop: spacing.md,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  doneText: {
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.primary,
  },
});
