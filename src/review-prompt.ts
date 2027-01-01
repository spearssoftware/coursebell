import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useFocusEffect } from 'expo-router';
import * as StoreReview from 'expo-store-review';
import { canScheduleExactAlarms } from '../modules/exact-alarms';
import { computeBellTimes } from './lib/bell-engine';
import { resolveDay } from './lib/day-resolver';
import { endsAfterStart, isValidTime, toMinutes } from './lib/time-utils';
import { selectIsPro, useProStore } from './store/pro-store';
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
export const SETTLE_MS = 5000;

interface ReviewPromptState {
  /** When bells were first seen set up to ring on time, with no break noticed since. */
  bellsSince: number | null;
  lastAskedAt: number | null;
}

/** Whether these periods ring any bell on `day`, past ones included. */
function ringsBells(periods: Period[], warningMinutes: number, day: Date): boolean {
  const beforeMidnight = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, 0, 0, -1);
  return computeBellTimes(periods, warningMinutes, beforeMidnight, day).length > 0;
}

/**
 * Whether today's bells have rung and the last period is well over. A day with
 * a period whose times can't be trusted never counts: class may still be on.
 */
export function isAfterSchool(periods: Period[], warningMinutes: number, now: Date): boolean {
  if (!periods.every((p) => isValidTime(p.startTime) && isValidTime(p.endTime) && endsAfterStart(p.startTime, p.endTime))) {
    return false;
  }
  if (!ringsBells(periods, warningMinutes, now)) return false;
  const lastEnd = Math.max(...periods.map((p) => toMinutes(p.endTime)));
  return now.getHours() * 60 + now.getMinutes() >= lastEnd + MINUTES_AFTER_SCHOOL;
}

/** After school on a day whose bells rang: never mid-class, never while muted. */
export function isGoodMoment(now: Date): boolean {
  const { isLoaded, days, dayTypes, weekdayChoices, overrides } = useScheduleStore.getState();
  const { notificationsEnabled, warningMinutes, isMutedToday } = useSettingsStore.getState();
  if (!isLoaded || !notificationsEnabled || isMutedToday()) return false;
  // Day types and calendar dates can move the end of school, or cancel it.
  const isPro = selectIsPro(useProStore.getState());
  const { periods } = resolveDay(now, { days, dayTypes, weekdayChoices, overrides, isPro });
  return isAfterSchool(periods, warningMinutes, now);
}

const saveState = (state: ReviewPromptState) =>
  AsyncStorage.setItem(REVIEW_PROMPT_KEY, JSON.stringify(state));

// Unreadable values count as never having happened. Times still to come mean the
// device clock was wrong when they were saved: the run of bells starts over, and
// the last ask counts as now, so setting a fast clock right can't bring a second
// one early.
async function loadState(nowMs: number): Promise<ReviewPromptState> {
  const json = await AsyncStorage.getItem(REVIEW_PROMPT_KEY);
  let saved: Partial<Record<keyof ReviewPromptState, unknown>> | null = null;
  try {
    saved = json ? JSON.parse(json) : null;
  } catch {
    // Starts over below.
  }
  const { bellsSince, lastAskedAt } = saved ?? {};
  const state: ReviewPromptState = {
    bellsSince: typeof bellsSince === 'number' && bellsSince <= nowMs ? bellsSince : null,
    lastAskedAt: typeof lastAskedAt === 'number' ? Math.min(lastAskedAt, nowMs) : null,
  };
  if (state.lastAskedAt !== null && state.lastAskedAt !== lastAskedAt) await saveState(state);
  return state;
}

async function bellsRingOnTime(now: Date): Promise<boolean> {
  const { notificationsEnabled, warningMinutes } = useSettingsStore.getState();
  // Without exact alarms Android rings bells late, which earns no rating.
  if (!notificationsEnabled || !canScheduleExactAlarms()) return false;
  // Any day of the week: a once-a-week class has no bells left in the booked
  // window right after it ends.
  const { days, dayTypes } = useScheduleStore.getState();
  // With Pro, every bell may live in day types instead of the weekdays.
  const schedules = selectIsPro(useProStore.getState()) ? [...days, ...dayTypes] : days;
  if (!schedules.some((s) => ringsBells(s.periods, warningMinutes, now))) return false;
  return (await Notifications.getPermissionsAsync()).status === 'granted';
}

/** Keeps the run of working bells up to date and says whether to ask now. */
export async function shouldAskForReview(now: Date = new Date()): Promise<boolean> {
  const onTime = await bellsRingOnTime(now);
  const nowMs = now.getTime();
  const state = await loadState(nowMs);
  if (!onTime) {
    if (state.bellsSince !== null) await saveState({ ...state, bellsSince: null });
    return false;
  }
  if (state.bellsSince === null) {
    await saveState({ ...state, bellsSince: nowMs });
    return false;
  }
  return (
    isGoodMoment(now) &&
    nowMs - state.bellsSince >= DAYS_OF_BELLS * DAY_MS &&
    (state.lastAskedAt === null || nowMs - state.lastAskedAt >= DAYS_BETWEEN_ASKS * DAY_MS)
  );
}

async function askForReview(stillShowing: () => boolean): Promise<void> {
  if (!(await StoreReview.isAvailableAsync())) return;
  // Checked again: the app may have been asleep since the timer was set.
  const now = new Date();
  if (!stillShowing() || !isGoodMoment(now)) return;
  // Saved first: a request that fails must not be retried on every visit.
  await saveState({ ...(await loadState(now.getTime())), lastAskedAt: now.getTime() });
  await StoreReview.requestReview();
}

const warn = (e: unknown) => console.warn('Failed to ask for a store review', e);

/**
 * Asks for a store rating when the Today screen is showing at a good moment.
 * The screen re-renders as time passes, which is what notices school ending.
 */
export function useReviewPrompt(): void {
  const goodMoment = isGoodMoment(new Date());
  const notificationsEnabled = useSettingsStore((s) => s.notificationsEnabled);

  // The switch is on another tab, where the focus effect below doesn't run.
  useEffect(() => {
    if (!notificationsEnabled) shouldAskForReview().catch(warn);
  }, [notificationsEnabled]);

  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let visit = 0;
      const stop = () => {
        visit++;
        clearTimeout(timer);
      };
      const check = async () => {
        stop();
        const current = visit;
        if ((await shouldAskForReview()) && current === visit) {
          timer = setTimeout(() => askForReview(() => current === visit).catch(warn), SETTLE_MS);
        }
      };
      if (AppState.currentState === 'active') check().catch(warn);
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
