import { effectiveBellSounds } from '../sound-catalog';
import { DEFAULT_BELL_SOUNDS } from '../../types';

describe('effectiveBellSounds', () => {
  const chosen = { start: 'church_bell', warning: 'whistle', end: 'boing' } as const;

  it('keeps every choice for a Pro user', () => {
    expect(effectiveBellSounds(chosen, true)).toEqual(chosen);
  });

  it('rings the default in place of a Pro sound without Pro, and keeps free choices', () => {
    expect(effectiveBellSounds(chosen, false)).toEqual({
      start: DEFAULT_BELL_SOUNDS.start,
      warning: 'whistle',
      end: DEFAULT_BELL_SOUNDS.end,
    });
  });

  it('leaves the stored choice untouched', () => {
    const stored = { ...chosen };
    effectiveBellSounds(stored, false);
    expect(stored).toEqual(chosen);
  });
});
