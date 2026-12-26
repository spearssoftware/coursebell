import { mkdtempSync, readdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const ROOT = join(__dirname, '..', '..', '..');
const mockSourceRoot = mkdtempSync(join(tmpdir(), 'legacy-sounds-'));

jest.mock('expo/config-plugins', () => ({
  withXcodeProject: (config: unknown, action: (c: unknown) => unknown) => action(config),
  IOSConfig: {
    Paths: { getSourceRoot: () => mockSourceRoot },
    XcodeUtils: {
      addResourceFileToGroup: ({ filepath, project }: { filepath: string; project: { files: string[] } }) => {
        project.files.push(filepath);
        return project;
      },
    },
  },
}));

const withLegacyIosSounds = require('../../../plugins/with-legacy-ios-sounds');

describe('with-legacy-ios-sounds', () => {
  afterAll(() => rmSync(mockSourceRoot, { recursive: true, force: true }));

  it('bundles hyphenated copies of the ten renamed sounds only, not the Pro sounds', () => {
    const files: string[] = [];
    const project = { files, hasFile: (f: string) => files.includes(f) };
    withLegacyIosSounds({ modRequest: { projectRoot: ROOT, projectName: 'CourseBell' }, modResults: project });

    expect(readdirSync(mockSourceRoot).sort()).toEqual([
      'classic-alarm.wav', 'dinner-bell.wav', 'double-beep.wav', 'eight-bit.wav', 'melodic-alarm.wav',
      'retro-sms.wav', 'school-bell.wav', 'soft-triple.wav', 'sonar-alarm.wav', 'up-and-down.wav',
    ]);
    expect(files).toHaveLength(10);
  });
});
