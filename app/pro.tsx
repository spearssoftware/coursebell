import { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator, AppState } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Redirect } from 'expo-router';
import { buyPro, fetchProPrice, restorePro } from '../src/lib/purchases';
import { selectIsPro, useProStore } from '../src/store/pro-store';
import { isProOffered } from '../src/components/ProLock';
import { colors, spacing, borderRadius, fontSize } from '../src/theme';

const FEATURES: Array<{ icon: keyof typeof Ionicons.glyphMap; title: string; detail: string }> = [
  {
    icon: 'albums-outline',
    title: 'Day types',
    detail: 'Name your early-release, assembly and A/B days, and choose which weekdays use them.',
  },
  {
    icon: 'calendar-outline',
    title: 'Calendar and holidays',
    detail: 'Set a day type or no school for any date, and add your country’s public holidays.',
  },
  {
    icon: 'options-outline',
    title: 'Per-period options',
    detail: 'Give a period its own sound, an extra warning bell and a colour.',
  },
  {
    icon: 'musical-notes-outline',
    title: '18 more sounds',
    detail: 'Bells, chimes, alarms and fun sounds, thirty in all.',
  },
];

type Message = 'purchased' | 'restored' | 'none' | 'unreachable';

const MESSAGES: Record<Message, string> = {
  purchased: 'Pro unlocked. Thank you!',
  restored: 'Pro restored.',
  none: 'No previous purchase found for this Apple ID.',
  unreachable: 'Could not reach the App Store. Try again later.',
};

// Pro is not offered on Android; a stale link lands on the home screen instead.
export default function ProScreen() {
  return isProOffered() ? <ProOffer /> : <Redirect href="/" />;
}

function ProOffer() {
  const isPro = useProStore(selectIsPro);
  const pending = useProStore((s) => s.pending);
  // undefined while loading, null when the store could not be reached.
  const [price, setPrice] = useState<string | null | undefined>(undefined);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const wasPending = useRef(pending);

  useEffect(() => {
    let active = true;
    const load = () =>
      fetchProPrice().then((p) => {
        if (active) setPrice((current) => p ?? current ?? null);
      });
    load();
    // Opened offline: ask again when the app comes back to the foreground.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  // An Ask to Buy approval arrives later through the store listener.
  useEffect(() => {
    if (wasPending.current && isPro) setMessage('purchased');
    wasPending.current = pending;
  }, [isPro, pending]);

  // A cancelled purchase or restore leaves the screen as it was.
  const handleBuy = async () => {
    setBusy(true);
    const result = await buyPro();
    setBusy(false);
    // An Ask to Buy approval can arrive while a retry's sheet is open.
    if (result === 'purchased' || selectIsPro(useProStore.getState())) {
      setMessage('purchased');
    } else if (result === 'pending') {
      setMessage(null);
    } else if (result === 'failed') {
      setMessage(null);
      Alert.alert('Purchase Failed', 'The purchase could not be completed. You have not been charged.');
    }
  };

  const handleRestore = async () => {
    setBusy(true);
    const result = await restorePro();
    setBusy(false);
    if (result !== 'cancelled') setMessage(result);
  };

  const statusText = message
    ? MESSAGES[message]
    : pending && !isPro
      ? 'Waiting for approval.'
      : null;

  const buyLabel = price ? `Unlock Pro — ${price}` : 'Store unavailable';

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Ionicons name="star" size={40} color={colors.primary} />
        <Text style={styles.title}>CourseBell Pro</Text>
        <Text style={styles.subtitle}>A one-time purchase, shared with your family.</Text>
      </View>

      <View style={styles.card}>
        {FEATURES.map((feature, index) => (
          <View
            key={feature.title}
            style={[styles.featureRow, index < FEATURES.length - 1 && styles.featureRowBorder]}
          >
            <Ionicons name={feature.icon} size={22} color={colors.primary} />
            <View style={styles.featureText}>
              <Text style={styles.featureTitle}>{feature.title}</Text>
              <Text style={styles.featureDetail}>{feature.detail}</Text>
            </View>
          </View>
        ))}
      </View>

      {statusText && <Text style={styles.status}>{statusText}</Text>}

      {isPro ? (
        <View style={styles.unlocked}>
          <Ionicons name="checkmark-circle" size={22} color={colors.success} />
          <Text style={styles.unlockedText}>Unlocked</Text>
        </View>
      ) : (
        <TouchableOpacity
          style={[styles.buyButton, (busy || !price) && styles.buyButtonDisabled]}
          onPress={handleBuy}
          disabled={busy || !price}
          activeOpacity={0.8}
        >
          {busy || price === undefined ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Text style={styles.buyButtonText}>{buyLabel}</Text>
          )}
        </TouchableOpacity>
      )}

      <TouchableOpacity style={styles.restoreButton} onPress={handleRestore} disabled={busy}>
        <Text style={styles.restoreText}>Restore Purchase</Text>
      </TouchableOpacity>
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
  header: {
    alignItems: 'center',
    marginVertical: spacing.lg,
    gap: spacing.sm,
  },
  title: {
    fontSize: fontSize.xl,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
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
  featureRow: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
  },
  featureRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  featureText: {
    flex: 1,
    gap: 2,
  },
  featureTitle: {
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.text,
  },
  featureDetail: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  status: {
    fontSize: fontSize.md,
    color: colors.text,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  buyButton: {
    marginTop: spacing.lg,
    backgroundColor: colors.primary,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  buyButtonDisabled: {
    opacity: 0.5,
  },
  buyButtonText: {
    color: colors.white,
    fontSize: fontSize.md,
    fontWeight: '600',
  },
  unlocked: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  unlockedText: {
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.success,
  },
  restoreButton: {
    marginTop: spacing.md,
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  restoreText: {
    color: colors.primary,
    fontSize: fontSize.md,
  },
});
