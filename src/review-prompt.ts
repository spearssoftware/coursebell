import { useCallback } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useFocusEffect } from 'expo-router';
import * as StoreReview from 'expo-store-review';
import { computeBellTimes, computeUpcomingBells } from './lib/bell-engine';
import { endsAfterStart, isValidTime, toMinutes } from './lib/time-utils';
import { useScheduleStore } from './store/schedule-store';
import { useSettingsStore } from './store/settings-store';
import type { Period } from './types';

export const REVIEW_PROMPT_KEY = '@classhop/reviewPrompt';

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS_OF_BELLS = 14;
// The stores cap how often their pop-up appears (Apple: three times a year)
// and never say whether it did, so this counts asks, not pop-ups seen.
const DAYS_BETWEEN_ASKS = 180;
const MINUTES_AFTER_SCHOOL = 5;
// Lets the screen settle, so opening the app isn't met by a pop-up.
export const SETTLE_MS = 2000;

interface ReviewPromptState {
  /** When bells were first seen set up to ring, with no break noticed since. */
  bellsSince: number | null;
  lastAskedAt: number | null;
}

/**
 * Whether today's bells have rung and the last period is well over. A day with
 * a period whose times can't be trusted never counts: class may still be on.
 */
export function isAfterSchool(periods: Period[], warningMinutes: number, now: Date): boolean {
  if (!periods.every((p) => isValidTime(p.startTime) && isValidTime(p.endTime) && endsAfterStart(p.startTime, p.endTime))) {
    return false;
  }
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, -1);
  if (computeBellTimes(periods, warningMinutes, midnight, now).length === 0) return false;
  const lastEnd = Math.max(...periods.map((p) => toMinutes(p.endTime)));
  return now.getHours() * 60 + now.getMinutes() >= lastEnd + MINUTES_AFTER_SCHOOL;
}

/** After school on a day whose bells rang: never mid-class, never while muted. */
export function isGoodMoment(now: Date): boolean {
  const { isLoaded, days } = useScheduleStore.getState();
  const { notificationsEnabled, warningMinutes, isMutedToday } = useSettingsStore.getState();
  if (!isLoaded || !notificationsEnabled || isMutedToday()) return false;
  const periods = days.find((d) => d.dayOfWeek === now.getDay())?.periods ?? [];
  return isAfterSchool(periods, warningMinutes, now);
}

async function loadState(): Promise<ReviewPromptState> {
  const json = await AsyncStorage.getItem(REVIEW_PROMPT_KEY);
  return { bellsSince: null, lastAskedAt: null, ...(json ? JSON.parse(json) : {}) };
}

const saveState = (state: ReviewPromptState) =>
  AsyncStorage.setItem(REVIEW_PROMPT_KEY, JSON.stringify(state));

async function bellsCanRing(now: Date): Promise<boolean> {
  const { notificationsEnabled, warningMinutes } = useSettingsStore.getState();
  if (!notificationsEnabled) return false;
  if (computeUpcomingBells(useScheduleStore.getState().days, warningMinutes, now).length === 0) return false;
  return (await Notifications.getPermissionsAsync()).status === 'granted';
}

/** Keeps the run of working bells up to date and says whether to ask now. */
export async function shouldAskForReview(now: Date = new Date()): Promise<boolean> {
  const canRing = await bellsCanRing(now);
  const state = await loadState();
  if (!canRing) {
    if (state.bellsSince !== null) await saveState({ ...state, bellsSince: null });
    return false;
  }
  const nowMs = now.getTime();
  // A start in the future means the device clock was wrong when it was saved.
  if (state.bellsSince === null || state.bellsSince > nowMs) {
    await saveState({ ...state, bellsSince: nowMs });
    return false;
  }
  return (
    isGoodMoment(now) &&
    nowMs - state.bellsSince >= DAYS_OF_BELLS * DAY_MS &&
    (state.lastAskedAt === null || nowMs - state.lastAskedAt >= DAYS_BETWEEN_ASKS * DAY_MS)
  );
}

async function askForReview(): Promise<void> {
  // Checked again: the app may have been asleep since the timer was set.
  if (!isGoodMoment(new Date()) || !(await StoreReview.isAvailableAsync())) return;
  // Saved first: a request that fails must not be retried on every visit.
  await saveState({ ...(await loadState()), lastAskedAt: Date.now() });
  await StoreReview.requestReview();
}

/**
 * Asks for a store rating when the Today screen is showing at a good moment.
 * The screen re-renders as time passes, which is what notices school ending.
 */
export function useReviewPrompt(): void {
  const goodMoment = isGoodMoment(new Date());
  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let visit = 0;
      const warn = (e: unknown) => console.warn('Failed to ask for a store review', e);
      const stop = () => {
        visit++;
        clearTimeout(timer);
      };
      const check = async () => {
        stop();
        const current = visit;
        if ((await shouldAskForReview()) && current === visit) {
          timer = setTimeout(() => askForReview().catch(warn), SETTLE_MS);
        }
      };
      if (AppState.currentState !== 'background') check().catch(warn);
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') check().catch(warn);
        else stop();
      });
      return () => {
        stop();
        sub.remove();
      };
    }, [goodMoment]),
  );
}
