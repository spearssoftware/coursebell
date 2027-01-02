import { DEFAULT_BELL_SOUNDS, isProSound } from '../types';
import type { BellSound, BellSounds } from '../types';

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
  'church_bell': require('../../assets/sounds/church_bell.wav'),
  'hand_bell': require('../../assets/sounds/hand_bell.wav'),
  'ship_bell': require('../../assets/sounds/ship_bell.wav'),
  'temple_bell': require('../../assets/sounds/temple_bell.wav'),
  'bike_bell': require('../../assets/sounds/bike_bell.wav'),
  'wind_chime': require('../../assets/sounds/wind_chime.wav'),
  'glass_chime': require('../../assets/sounds/glass_chime.wav'),
  'marimba': require('../../assets/sounds/marimba.wav'),
  'music_box': require('../../assets/sounds/music_box.wav'),
  'door_chime': require('../../assets/sounds/door_chime.wav'),
  'digital_alarm': require('../../assets/sounds/digital_alarm.wav'),
  'pulse_alarm': require('../../assets/sounds/pulse_alarm.wav'),
  'buzzer': require('../../assets/sounds/buzzer.wav'),
  'siren_sweep': require('../../assets/sounds/siren_sweep.wav'),
  'arcade_coin': require('../../assets/sounds/arcade_coin.wav'),
  'laser': require('../../assets/sounds/laser.wav'),
  'slide_whistle': require('../../assets/sounds/slide_whistle.wav'),
  'boing': require('../../assets/sounds/boing.wav'),
};

/**
 * The Settings sounds as they ring: without Pro, a Pro sound rings that bell
 * type's default. The stored choice is kept, so buying again restores it.
 */
export function effectiveBellSounds(bellSounds: BellSounds, isPro: boolean): BellSounds {
  if (isPro) return bellSounds;
  const ring = (type: keyof BellSounds) => (isProSound(bellSounds[type]) ? DEFAULT_BELL_SOUNDS[type] : bellSounds[type]);
  return { start: ring('start'), warning: ring('warning'), end: ring('end') };
}
