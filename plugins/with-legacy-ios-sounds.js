// The sound files were renamed from hyphens to underscores for Android
// (school-bell.wav -> school_bell.wav). Bells that an older iOS build booked
// stay pending across an app update and still name the hyphenated file, and
// iOS plays its default sound when that file is missing. Bundling a hyphenated
// copy of each renamed sound on iOS keeps those bells on their own sound until
// the app next rebooks them. Remove this once installs of 1.1.5 and earlier no
// longer matter.
const fs = require('fs');
const path = require('path');
const { IOSConfig, withXcodeProject } = require('expo/config-plugins');

const SOUNDS_DIR = 'assets/sounds';
// Only the sounds that were renamed. Sounds added later never had a
// hyphenated name, so copying them would only grow the app.
const RENAMED = [
  'school_bell', 'dinner_bell', 'sonar_alarm', 'classic_alarm', 'melodic_alarm',
  'double_beep', 'up_and_down', 'retro_sms', 'soft_triple', 'eight_bit',
];

module.exports = function withLegacyIosSounds(config) {
  return withXcodeProject(config, (config) => {
    const { projectRoot, projectName } = config.modRequest;
    const soundsDir = path.join(projectRoot, SOUNDS_DIR);
    const sourceRoot = IOSConfig.Paths.getSourceRoot(projectRoot);
    for (const name of RENAMED) {
      const file = `${name}.wav`;
      const legacyName = file.replace(/_/g, '-');
      fs.copyFileSync(path.join(soundsDir, file), path.join(sourceRoot, legacyName));
      if (config.modResults.hasFile(`${projectName}/${legacyName}`)) continue;
      config.modResults = IOSConfig.XcodeUtils.addResourceFileToGroup({
        filepath: `${projectName}/${legacyName}`,
        groupName: projectName,
        isBuildFile: true,
        project: config.modResults,
      });
    }
    return config;
  });
};
