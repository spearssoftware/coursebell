import { useCallback } from 'react';
import { Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { selectIsPro, useProStore } from '../store/pro-store';
import { colors } from '../theme';

/**
 * Pro is sold only through the App Store, so Android shows the free app with
 * no locks and no way into the Pro screen.
 */
export function isProOffered(): boolean {
  return Platform.OS === 'ios';
}

/**
 * Gate for Pro actions: requirePro runs the action for Pro users and opens the
 * Pro screen for everyone else, or does nothing where Pro is not offered.
 */
export function useProGate() {
  const isPro = useProStore(selectIsPro);
  const router = useRouter();
  const requirePro = useCallback((action: () => void) => {
    if (isPro) {
      action();
    } else if (isProOffered()) {
      router.push('/pro');
    }
  }, [isPro, router]);
  return { isPro, requirePro };
}

/**
 * Pro status at this moment, for confirmations and pickers that can outlive
 * a refund arriving while they are open.
 */
export function isProNow(): boolean {
  return selectIsPro(useProStore.getState());
}

export function LockBadge({ size = 16 }: { size?: number }) {
  return (
    <Ionicons
      name="lock-closed"
      size={size}
      color={colors.textTertiary}
      accessibilityLabel="Requires CourseBell Pro"
    />
  );
}
