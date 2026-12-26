import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { extraWarningMinutesOf, formatTimeDisplay } from '../lib/time-utils';
import { colors, spacing, borderRadius, fontSize, periodColourValue, PERIOD_COLOUR_NAMES } from '../theme';
import type { Period, PeriodColour } from '../types';

/** A period's colour (Pro) as a dot beside its label; nothing for no colour. */
export function PeriodSwatch({ colour }: { colour: Period['colour'] }) {
  const value = periodColourValue(colour);
  if (!value) return null;
  return (
    <View
      style={[swatchStyles.swatch, { backgroundColor: value }]}
      accessible
      accessibilityLabel={`Colour: ${PERIOD_COLOUR_NAMES[colour as PeriodColour]}`}
    />
  );
}

const swatchStyles = StyleSheet.create({
  swatch: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
});

interface PeriodRowProps {
  period: Period;
  isActive?: boolean;
  isPast?: boolean;
}

export function PeriodRow({ period, isActive = false, isPast = false }: PeriodRowProps) {
  // Callers pass a free user's periods without Pro options, so an extra warning here rings.
  const hasBell =
    period.bellAtStart || period.bellAtEnd || period.bellBeforeEnd || extraWarningMinutesOf(period) !== undefined;
  const iconColor = isActive ? colors.primary : isPast ? colors.textTertiary : colors.textSecondary;

  return (
    <View
      style={[
        styles.container,
        isActive && styles.activeContainer,
        isPast && styles.pastContainer,
      ]}
    >
      <View style={[styles.indicator, isActive && styles.activeIndicator]} />
      <View style={styles.content}>
        <View style={styles.labelRow}>
          <PeriodSwatch colour={period.colour} />
          <Text style={[styles.label, isPast && styles.pastText, isActive && styles.activeLabel]}>
            {period.label}
          </Text>
        </View>
        <Text style={[styles.time, isPast && styles.pastText]}>
          {formatTimeDisplay(period.startTime)} – {formatTimeDisplay(period.endTime)}
        </Text>
      </View>
      {hasBell && (
        <Ionicons name="notifications" size={16} color={iconColor} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.sm,
    marginBottom: spacing.xs,
  },
  activeContainer: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: colors.primaryLight,
  },
  pastContainer: {
    opacity: 0.5,
  },
  indicator: {
    width: 4,
    height: 32,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginRight: spacing.md,
  },
  activeIndicator: {
    backgroundColor: colors.primary,
  },
  content: {
    flex: 1,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    marginBottom: 2,
  },
  label: {
    flexShrink: 1,
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.text,
  },
  activeLabel: {
    color: colors.primary,
  },
  time: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  pastText: {
    color: colors.textTertiary,
  },
});
