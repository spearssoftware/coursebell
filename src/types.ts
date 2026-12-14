export interface Period {
  id: string;
  label: string;
  startTime: string; // "HH:MM" format
  endTime: string; // "HH:MM" format
  sortOrder: number;
  bellAtStart: boolean;
  bellAtEnd: boolean;
  bellBeforeEnd: boolean;
}

export interface DaySchedule {
  dayOfWeek: number; // 0=Sun, 1=Mon ... 6=Sat
  periods: Period[];
}

export const BELL_SOUND_IDS = ['school-bell', 'dinner-bell', 'chime', 'sonar-alarm', 'classic-alarm', 'melodic-alarm', 'double-beep', 'up-and-down', 'retro-sms', 'soft-triple', 'whistle', 'eight-bit'] as const;

export type BellSound = (typeof BELL_SOUND_IDS)[number];

// Android resource names allow only lowercase letters, digits and underscores, so
// the files can't share the hyphenated ids saved in people's settings.
export const bellSoundFile = (sound: BellSound): string => `${sound.replace(/-/g, '_')}.wav`;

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

export interface ScheduleSnapshot {
  id: string;
  timestamp: number;
  label: string;
  days: DaySchedule[];
}

export interface UserSettings {
  bellSounds: BellSounds;
  warningMinutes: number;
  timeBetweenPeriods: number;
  notificationsEnabled: boolean;
}

