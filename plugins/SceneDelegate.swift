internal import Expo
import React

// Copied into ios/ by plugins/with-scene-lifecycle.js at prebuild. Creates the
// window and starts React Native under the UIScene life cycle, and hands scene
// events to the AppDelegate so Expo modules and RCTLinkingManager still get them.
@objc(SceneDelegate)
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  private var appDelegate: AppDelegate {
    guard let delegate = UIApplication.shared.delegate as? AppDelegate else {
      fatalError("SceneDelegate requires the app delegate to be AppDelegate.")
    }
    return delegate
  }

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene else {
      return
    }
    guard let factory = appDelegate.reactNativeFactory else {
      fatalError("SceneDelegate found no React Native factory. AppDelegate must create it in application(_:didFinishLaunchingWithOptions:).")
    }

    let window = UIWindow(windowScene: windowScene)
    self.window = window
    let previousWindow = appDelegate.window
    // Modules such as expo-system-ui read UIApplication.shared.delegate?.window.
    appDelegate.window = window

    if let rootViewController = previousWindow?.rootViewController {
      // UIKit reconnected a scene it had discarded while React Native kept
      // running: move the existing root over instead of starting a second surface.
      previousWindow?.rootViewController = nil
      window.rootViewController = rootViewController
      window.makeKeyAndVisible()
    } else {
      // Linking.getInitialURL() reads the URL from launch options, which are
      // empty under the scene life cycle, so rebuild them from the connection options.
      factory.startReactNative(
        withModuleName: "main",
        in: window,
        launchOptions: Self.launchOptions(from: connectionOptions))
    }

    connectionOptions.urlContexts.forEach { open($0) }
    connectionOptions.userActivities.forEach { continueActivity($0) }
  }

  // appDelegate.window keeps the old window so a reconnect can reuse its root.
  func sceneDidDisconnect(_ scene: UIScene) {
    window = nil
  }

  func sceneDidBecomeActive(_ scene: UIScene) {
    appDelegate.applicationDidBecomeActive(UIApplication.shared)
  }

  func sceneWillResignActive(_ scene: UIScene) {
    appDelegate.applicationWillResignActive(UIApplication.shared)
  }

  func sceneWillEnterForeground(_ scene: UIScene) {
    appDelegate.applicationWillEnterForeground(UIApplication.shared)
  }

  func sceneDidEnterBackground(_ scene: UIScene) {
    appDelegate.applicationDidEnterBackground(UIApplication.shared)
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    URLContexts.forEach { open($0) }
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    continueActivity(userActivity)
  }

  private func open(_ context: UIOpenURLContext) {
    var options: [UIApplication.OpenURLOptionsKey: Any] = [.openInPlace: context.options.openInPlace]
    if let sourceApplication = context.options.sourceApplication {
      options[.sourceApplication] = sourceApplication
    }
    if let annotation = context.options.annotation {
      options[.annotation] = annotation
    }
    _ = appDelegate.application(UIApplication.shared, open: context.url, options: options)
  }

  private func continueActivity(_ userActivity: NSUserActivity) {
    _ = appDelegate.application(UIApplication.shared, continue: userActivity) { _ in }
  }

  private static func launchOptions(
    from connectionOptions: UIScene.ConnectionOptions
  ) -> [UIApplication.LaunchOptionsKey: Any]? {
    // Raw keys: the typed UIApplication.LaunchOptionsKey constants are deprecated
    // since iOS 26, but RCTLinkingManager still reads these exact keys.
    var launchOptions: [UIApplication.LaunchOptionsKey: Any] = [:]
    if let url = connectionOptions.urlContexts.first?.url {
      launchOptions[UIApplication.LaunchOptionsKey(rawValue: "UIApplicationLaunchOptionsURLKey")] = url
    }
    if let activity = connectionOptions.userActivities.first(where: { $0.activityType == NSUserActivityTypeBrowsingWeb }) {
      launchOptions[UIApplication.LaunchOptionsKey(rawValue: "UIApplicationLaunchOptionsUserActivityDictionaryKey")] = [
        "UIApplicationLaunchOptionsUserActivityTypeKey": activity.activityType,
        "UIApplicationLaunchOptionsUserActivityKey": activity,
      ]
    }
    return launchOptions.isEmpty ? nil : launchOptions
  }
}
