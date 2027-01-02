# CourseBell

A mobile app that keeps students and teachers on track with customizable school bell schedules and timely notifications. Set up your periods, get alerts before they start and end, and share schedules instantly via QR code.

## Features

- **Live countdown** — see the current period highlighted and a real-time countdown to the next bell
- **Flexible schedules** — configure periods (name, start/end time, bells) independently for each weekday
- **Smart notifications** — get notified when periods start, when they're about to end (1–15 min warning), and when they end
- **Mute today** — silence all bells for the day with one tap
- **QR sharing** — generate a QR code or deep link to share your full schedule with others
- **Copy days** — duplicate one day's periods to another to set up similar schedules quickly
- **Onboarding** — guided first-launch flow that walks through setup, notification permissions and, on Android, exact alarms

## Tech Stack

- [Expo](https://expo.dev) (SDK 54) with [Expo Router](https://docs.expo.dev/router/introduction/)
- React Native 0.81 (New Architecture)
- TypeScript
- Zustand for state management
- Jest + React Native Testing Library

## Getting Started

```bash
npm install
npm start
```

Press `i` to open in the iOS Simulator or scan the QR code with Expo Go.

To build and run the native app, with real bell notifications:

```bash
npm run ios       # iOS Simulator
npm run android   # Android emulator or a connected device
```

The Android build needs the Android SDK, with `ANDROID_HOME` set, and JDK 17.

## Testing

```bash
npm test
npm run test:watch
```

## Public holiday data

`assets/holidays.json` holds every country's nationwide public holidays from the `holidays` Python package (MIT; its notice is shown under Settings → Acknowledgements). It covers the year it was generated through three years ahead, so regenerate it once a year in a throwaway virtual environment and commit the result:

```bash
python3 -m venv /tmp/holidays-venv && /tmp/holidays-venv/bin/pip install -r scripts/requirements-holidays.txt && /tmp/holidays-venv/bin/python scripts/generate-holidays.py
```

## Releasing

Bump the version and merge it to `main` through a pull request. The Release
workflow then uploads the build to TestFlight, tags `app-v<version>`, starts the
Google Play build once it is enabled, and creates the GitHub Release. See
`CLAUDE.md` for the full steps.

```bash
npm run release -- patch   # 0.6.0 → 0.6.1
npm run release -- minor   # 0.6.0 → 0.7.0
npm run release -- major   # 0.6.0 → 1.0.0
```

## CI/CD

| Workflow | Trigger | What it does |
| --- | --- | --- |
| **CI** (`ci.yml`) | Push to `main`, PRs | Type check, Jest tests, signed Android release build |
| **Release** (`release.yml`) | Version bump merged to `main`, `app-v*` tag push, manual | Test, build iOS app, upload to TestFlight, tag and release |
| **Release Android** (`release-android.yml`) | Started by Release or an `app-v*` tag push (once enabled), manual | Build Android app and upload to Google Play internal testing |
