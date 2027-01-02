import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { bellSoundFile } from '../bell-engine';
import { BELL_SOUND_CATEGORIES, BELL_SOUND_IDS, PRO_SOUND_IDS } from '../../types';

const ROOT = join(__dirname, '..', '..', '..');

describe('sound assets', () => {
  it('has thirty sounds, eighteen of them Pro, with ids Android accepts (AC 9)', () => {
    expect(BELL_SOUND_IDS).toHaveLength(30);
    expect(PRO_SOUND_IDS).toHaveLength(18);
    for (const id of PRO_SOUND_IDS) expect(id).toMatch(/^[a-z0-9_]+$/);
    expect(new Set(BELL_SOUND_IDS).size).toBe(30);
  });

  it('puts every sound under exactly one heading', () => {
    expect(BELL_SOUND_CATEGORIES.map((c) => c.title)).toEqual(['Bells', 'Chimes', 'Alarms', 'Fun']);
    const listed = BELL_SOUND_CATEGORIES.flatMap((c) => [...c.sounds]);
    expect([...listed].sort()).toEqual([...BELL_SOUND_IDS].sort());
  });

  it('has a bundled wav for every sound id', () => {
    for (const id of BELL_SOUND_IDS) {
      expect({ id, exists: existsSync(join(ROOT, 'assets', 'sounds', bellSoundFile(id))) }).toEqual({ id, exists: true });
    }
  });

  it('registers exactly the sound ids in the expo-notifications plugin config', () => {
    const appJson = JSON.parse(readFileSync(join(ROOT, 'app.json'), 'utf8')) as {
      expo: { plugins: Array<string | [string, { sounds?: string[] }]> };
    };
    const plugin = appJson.expo.plugins.find(
      (p): p is [string, { sounds?: string[] }] => Array.isArray(p) && p[0] === 'expo-notifications',
    );
    const registered = [...(plugin?.[1].sounds ?? [])].sort();
    const expected = BELL_SOUND_IDS.map((id) => `./assets/sounds/${bellSoundFile(id)}`).sort();
    expect(registered).toEqual(expected);
  });
});
