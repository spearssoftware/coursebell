export interface Period {
  id: string;
  label: string;
  startTime: string; // "HH:MM" format
  endTime: string; // "HH:MM" format
  sortOrder: number;
  bellAtStart: boolean;
  bellAtEnd: boolean;
  bellBeforeEnd: boolean;
  // Pro per-period options. Absent means the Settings behaviour.
  soundOverride?: BellSound;
  extraWarningMinutes?: number; // 1–15
  colour?: PeriodColour;
}

export const PERIOD_COLOURS = ['red', 'orange', 'amber', 'green', 'blue', 'indigo', 'purple', 'pink'] as const;

export type PeriodColour = (typeof PERIOD_COLOURS)[number];

export interface DaySchedule {
  dayOfWeek: number; // 0=Sun, 1=Mon ... 6=Sat
  periods: Period[];
}

export const BELL_SOUND_IDS = ['school-bell', 'dinner-bell', 'chime', 'sonar-alarm', 'classic-alarm', 'melodic-alarm', 'double-beep', 'up-and-down', 'retro-sms', 'soft-triple', 'whistle', 'eight-bit'] as const;

export type BellSound = (typeof BELL_SOUND_IDS)[number];

export const BELL_SOUND_LABELS: Record<BellSound, string> = {
  'school-bell': 'School Bell',
  'dinner-bell': 'Dinner Bell',
  'chime': 'Chime',
  'sonar-alarm': 'Sonar Alarm',
  'classic-alarm': 'Classic Alarm',
  'melodic-alarm': 'Melodic Alarm',
  'double-beep': 'Double Beep',
  'up-and-down': 'Up and Down',
  'retro-sms': 'Retro SMS',
  'soft-triple': 'Soft Triple',
  'whistle': 'Whistle',
  'eight-bit': '8-Bit',
};

export interface BellSounds {
  start: BellSound;
  warning: BellSound;
  end: BellSound;
}

export const DEFAULT_BELL_SOUNDS: BellSounds = {
  start: 'school-bell',
  warning: 'double-beep',
  end: 'school-bell',
};

/** A named list of periods, such as "Early Release" (Pro). */
export interface DayType {
  id: string;
  name: string;
  periods: Period[];
}

/** Weekdays that can use a day type: Monday to Friday. */
export type ChoiceWeekday = 1 | 2 | 3 | 4 | 5;

export function isBellSound(value: unknown): value is BellSound {
  return typeof value === 'string' && (BELL_SOUND_IDS as readonly string[]).includes(value);
}

export function isChoiceWeekday(day: number): day is ChoiceWeekday {
  return Number.isInteger(day) && day >= 1 && day <= 5;
}

/** Day type id per weekday; an absent weekday rings its own periods. */
export type WeekdayChoices = Partial<Record<ChoiceWeekday, string>>;

/** One date's override (Pro). `date` is a local YYYY-MM-DD key. */
export interface DateOverride {
  date: string;
  kind: 'no-school' | 'day-type';
  dayTypeId?: string;
  label?: string;
  source: 'manual' | 'holiday';
}

export interface ProScheduleData {
  dayTypes: DayType[];
  weekdayChoices: WeekdayChoices;
  overrides: DateOverride[];
}

export interface ScheduleSnapshot {
  id: string;
  timestamp: number;
  label: string;
  days: DaySchedule[];
  // Absent in snapshots saved before Pro.
  pro?: ProScheduleData;
}

export interface UserSettings {
  bellSounds: BellSounds;
  warningMinutes: number;
  timeBetweenPeriods: number;
  notificationsEnabled: boolean;
}

