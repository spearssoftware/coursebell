// Adopts the UIScene life cycle, which apps built with the iOS 27 SDK must use
// or UIKit refuses to launch them. Expo SDK 57's prebuild template still
// starts React Native from the app delegate; SDK 58's template moved that into
// a SceneDelegate. This plugin backports that change. Remove it when upgrading
// to Expo SDK 58 or later.
const fs = require('fs');
const path = require('path');
const { IOSConfig, withAppDelegate, withInfoPlist } = require('expo/config-plugins');

const APP_DELEGATE_MARKER = '// SceneDelegate creates the window and starts React Native.';

// The SDK 57 template creates the window and starts React Native here; the
// SceneDelegate does both instead.
const APP_DELEGATE_WINDOW_SETUP =
  /\n#if os\(iOS\) \|\| os\(tvOS\)\n\s*window = UIWindow\(frame: UIScreen\.main\.bounds\)\n\s*factory\.startReactNative\([^)]*\)\n#endif\n/;

function withSceneManifest(config) {
  return withInfoPlist(config, (config) => {
    config.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).SceneDelegate',
          },
        ],
      },
    };
    return config;
  });
}

function withSceneAppDelegate(config) {
  return withAppDelegate(config, (config) => {
    const { contents, language } = config.modResults;
    if (language !== 'swift') {
      throw new Error(`with-scene-lifecycle expects a Swift AppDelegate, got ${language}.`);
    }
    if (contents.includes(APP_DELEGATE_MARKER)) {
      return config;
    }
    if (!APP_DELEGATE_WINDOW_SETUP.test(contents)) {
      throw new Error(
        'with-scene-lifecycle could not find the window setup block in AppDelegate.swift. ' +
          'The Expo template changed: update APP_DELEGATE_WINDOW_SETUP in plugins/with-scene-lifecycle.js.'
      );
    }
    config.modResults.contents = contents.replace(
      APP_DELEGATE_WINDOW_SETUP,
      `\n    ${APP_DELEGATE_MARKER}\n`
    );
    return config;
  });
}

function withSceneDelegateFile(config) {
  return IOSConfig.XcodeProjectFile.withBuildSourceFile(config, {
    filePath: 'SceneDelegate.swift',
    contents: fs.readFileSync(path.join(__dirname, 'SceneDelegate.swift'), 'utf8'),
    overwrite: true,
  });
}

module.exports = function withSceneLifecycle(config) {
  const expoMajor = Number(require('expo/package.json').version.split('.')[0]);
  if (expoMajor >= 58) {
    throw new Error(
      `Expo SDK ${expoMajor} ships its own SceneDelegate. Remove plugins/with-scene-lifecycle.js, plugins/SceneDelegate.swift and the app.json entry.`
    );
  }
  return withSceneDelegateFile(withSceneAppDelegate(withSceneManifest(config)));
};
