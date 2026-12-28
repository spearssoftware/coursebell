# Google Play listing

Source of truth for the CourseBell store listing on Google Play (package
`app.coursebell`, English (United States)). Edit here first, then paste into the
Play Console. Headings show Google's character limits. Every claim must hold for
the shipped Android app; privacy claims follow PRIVACY.md.

This is separate from `app-store-listing.md` because some of that copy is true
only on iOS, such as alerts that break through Focus.

## App name (30)

```text
CourseBell
```

## Short description (80)

```text
School bell schedule with period alerts and a live countdown to the next bell.
```

## Full description (4000)

```text
Never miss a bell. CourseBell rings at the start of every class, a few minutes before it ends, and when it's over, so you always know where you need to be.

Set up your week once: name each period, set its start and end times, and pick which bells it gets. CourseBell books your bells days ahead and tops them up in the background, so skipping a day in the app doesn't mean skipping your bells.

FOR TEACHERS
- Get a heads-up before class ends so you can wrap up on time
- Name periods your way: Advisory, Lunch Duty, Planning
- Share your bell schedule with students or colleagues who use CourseBell

FOR STUDENTS
- See a live countdown to the next bell
- Know when passing time is up before the next bell
- Scan a shared schedule in the app instead of typing it in

KEY FEATURES
- Live countdown to the next bell, with the current period highlighted
- Start, warning (1 to 15 minutes before the end), and end bells, each switchable per period
- 12 bell sounds, set separately for start, warning, and end
- A different schedule for each day of the week
- Copy one day's periods to another
- Mute all of today's bells with one tap
- Share schedules by QR code or link with other CourseBell users
- Importing a schedule saves your old one to history, ready to restore
- Catches AM/PM mix-ups in the day editor
- Works offline. No account and no ads.

Built for school weeks that repeat by weekday: the same bells every Monday, a different set for a weekly late-start day.
```

## Store settings

- App or game: App
- Category: Education
- Privacy policy: https://github.com/spearssoftware/coursebell/blob/main/PRIVACY.md

## Graphics

In `docs/play-store-assets/`:

- `icon-512.png`: app icon, 512 × 512
- `feature-graphic.png`: 1024 × 500, no transparency
- `phone/`: five captioned phone screenshots, 1080 × 1920, in display
  order (Google requires 9:16 or 16:9)

The screenshots come from the Android app on a Pixel 8 emulator with a sample
schedule and the status bar cropped off. The App Store frames can't be reused:
they show the iOS app and aren't 9:16. Retake the affected ones when a screen
changes.
