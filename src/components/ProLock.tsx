import { useCallback } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { selectIsPro, useProStore } from '../store/pro-store';
import { colors } from '../theme';

/** Gate for Pro actions: requirePro runs the action for Pro users and opens the Pro screen for everyone else. */
export function useProGate() {
  const isPro = useProStore(selectIsPro);
  const router = useRouter();
  const requirePro = useCallback((action: () => void) => {
    if (isPro) {
      action();
    } else {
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
