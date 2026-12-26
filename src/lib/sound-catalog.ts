import type { BellSound } from '../types';

/** Bundled sound files, for playing previews in the app. */
export const SOUND_ASSETS: Record<BellSound, ReturnType<typeof require>> = {
  'school-bell': require('../../assets/sounds/school_bell.wav'),
  'dinner-bell': require('../../assets/sounds/dinner_bell.wav'),
  'chime': require('../../assets/sounds/chime.wav'),
  'sonar-alarm': require('../../assets/sounds/sonar_alarm.wav'),
  'classic-alarm': require('../../assets/sounds/classic_alarm.wav'),
  'melodic-alarm': require('../../assets/sounds/melodic_alarm.wav'),
  'double-beep': require('../../assets/sounds/double_beep.wav'),
  'up-and-down': require('../../assets/sounds/up_and_down.wav'),
  'retro-sms': require('../../assets/sounds/retro_sms.wav'),
  'soft-triple': require('../../assets/sounds/soft_triple.wav'),
  'whistle': require('../../assets/sounds/whistle.wav'),
  'eight-bit': require('../../assets/sounds/eight_bit.wav'),
};
