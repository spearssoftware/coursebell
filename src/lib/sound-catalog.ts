import type { BellSound } from '../types';

/** Bundled sound files, for playing previews in the app. */
export const SOUND_ASSETS: Record<BellSound, ReturnType<typeof require>> = {
  'school-bell': require('../../assets/sounds/school-bell.wav'),
  'dinner-bell': require('../../assets/sounds/dinner-bell.wav'),
  'chime': require('../../assets/sounds/chime.wav'),
  'sonar-alarm': require('../../assets/sounds/sonar-alarm.wav'),
  'classic-alarm': require('../../assets/sounds/classic-alarm.wav'),
  'melodic-alarm': require('../../assets/sounds/melodic-alarm.wav'),
  'double-beep': require('../../assets/sounds/double-beep.wav'),
  'up-and-down': require('../../assets/sounds/up-and-down.wav'),
  'retro-sms': require('../../assets/sounds/retro-sms.wav'),
  'soft-triple': require('../../assets/sounds/soft-triple.wav'),
  'whistle': require('../../assets/sounds/whistle.wav'),
  'eight-bit': require('../../assets/sounds/eight-bit.wav'),
};
