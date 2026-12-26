import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

const PRO_KEY = '@classhop/pro';

export type ProStatus = 'yes' | 'no' | 'unknown';

interface ProState {
  /** The store's answer this session; 'unknown' until it has been asked. */
  status: ProStatus;
  /** The last answer the store gave, kept across launches for offline use. */
  lastKnown: boolean | null;
  /** A purchase is waiting for approval (Ask to Buy). */
  pending: boolean;
  isLoaded: boolean;
  loadPro: () => Promise<void>;
  setStatus: (status: 'yes' | 'no') => Promise<void>;
  setPending: (pending: boolean) => void;
}

export const useProStore = create<ProState>((set) => ({
  status: 'unknown',
  lastKnown: null,
  pending: false,
  isLoaded: false,

  loadPro: async () => {
    try {
      const saved = await AsyncStorage.getItem(PRO_KEY);
      set({ lastKnown: saved === 'yes' ? true : saved === 'no' ? false : null, isLoaded: true });
    } catch {
      set({ isLoaded: true });
    }
  },

  setStatus: async (status) => {
    set(status === 'yes'
      ? { status, lastKnown: true, pending: false }
      : { status, lastKnown: false });
    // A failed write must not undo the answer: a purchase is still a purchase.
    await AsyncStorage.setItem(PRO_KEY, status).catch((e) =>
      console.warn('Failed to cache the Pro status; the App Store is asked again next launch', e),
    );
  },

  // Once Pro is unlocked there is nothing left to wait for.
  setPending: (pending) => set((state) => ({ pending: pending && state.status !== 'yes' })),
}));

/** The one question the app asks: is Pro unlocked? Unknown falls back to the last known answer. */
export const selectIsPro = (s: Pick<ProState, 'status' | 'lastKnown'>): boolean =>
  s.status === 'yes' || (s.status === 'unknown' && s.lastKnown === true);
