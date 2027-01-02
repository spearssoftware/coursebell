# CourseBell Pro

Status: Reviewed
Date: 2026-11-27
Summary: A one-time in-app purchase that unlocks named day types, a calendar of date overrides with country holiday import, per-period options, and 18 more bell sounds.

Throughout this spec, "v1.1.1" means the last free release before Pro (v1.1.5 when implementation began). This changes no rule.

## Problem and goals

CourseBell holds one schedule per weekday and nothing else. Schools do not run that way: they have early-release days, assembly days, exam days, A/B days, and holidays. Today a user handles these by hand-editing a weekday and restoring it from history, or by tapping "Mute today" every day of a break.

The app is free and has no purchase code. It is the owner's most popular app.

Goals:

1. Add a single paid unlock, "CourseBell Pro", sold once per Apple ID and shared through Family Sharing.
2. Let Pro users describe the days their school actually has, and have the right bells ring on each date without daily intervention.
3. Remove or change no capability that is free in v1.1.1. Free users see new locked entry points to Pro; nothing they can do today is taken away or behaves differently.
4. Keep the app fully offline with no third-party service, as `PRIVACY.md` promises.

The main buyer is a teacher. Students are covered by Family Sharing.

## Non-goals

Out of scope for good:

- A subscription.
- Separate teacher and student tiers. There is one Pro.
- Any server, account, or sync.

Deferred to later work, each with its own spec:

- Android release. This spec must not block it (see Constraints).
- Lock Screen / Dynamic Island countdown and Home Screen widgets.
- Apple Watch app.
- Custom sound import or recording.
- Rotating A/B days that alternate each school day. Fixed A/B days (a weekday always points at the same day type) are in scope.
- State or province holidays.
- Importing a school's calendar file.
- Separately sold sound packs.
- Colour themes. Themes are a Pro feature, but they depend on the dark-mode rework and ship after it.
- Dark mode. It is free and ships as its own change.

Not part of this spec, but a hard prerequisite: the fix that schedules bells for days when the app is not opened. It is already in progress and releases on its own. Pro must not ship before it, because goal 2 depends on it. Whatever that fix uses to pick a date's periods must go through the rules in "Which bells ring on a date".

## Users and flows

### Buying Pro

1. Settings shows a new first section with one row: "CourseBell Pro". For a free user the row's right side reads "Unlock". For a Pro user it reads "Unlocked".
2. Tapping the row opens the Pro screen. It lists the four features (day types, calendar and holidays, per-period options, 18 more sounds), shows a button labelled "Unlock Pro — {price}" where `{price}` is the localized price string returned by the store, and a text button "Restore Purchase".
3. Tapping the unlock button starts the store's purchase sheet. On success the Pro screen shows "Pro unlocked. Thank you!" and every Pro feature is usable without restarting the app.
4. Tapping "Restore Purchase" asks the store for prior purchases. If Pro is found the screen shows "Pro restored." If not, it shows "No previous purchase found for this Apple ID."

### Locked features for free users

Pro features are visible in place with a lock icon. Tapping a locked control opens the Pro screen. Free users can look but not create or change Pro data.

The locked entry points a free user sees are exactly these: the "CourseBell Pro" row in Settings; the eighteen locked sounds in the sound pickers; a locked "Day Types" section and a locked "Calendar" row on the Schedule tab; and one locked row, "Pro options", on each period card in the period editor. The "Uses" control is not shown to free users.

### Day types (Pro)

A day type is a named list of periods, for example "Early Release", "Assembly", "A Day".

1. The Schedule tab gains a "Day Types" section below the weekday list, with one row per day type and an "Add Day Type" row.
2. Adding asks for a name, then opens the existing period editor for that day type. Adding, editing and deleting periods work as they do for a weekday. "Copy from…" in a day type's editor offers the five weekdays and the other day types as sources; a weekday's "Copy from…" also offers day types.
3. A day type can be renamed and deleted.
4. Each weekday's edit screen (Monday to Friday, the days the Schedule tab lists) gains a "Uses" control with the options "Its own periods" (default) and each day type by name. Choosing a day type makes that weekday ring the day type's bells. The weekday's own periods are kept and return when "Its own periods" is chosen again. While a weekday uses a day type, its editor shows the note "Not in use while {weekday} uses “{name}”." above its own periods, which stay editable. Saturday and Sunday have no "Uses" control, as they have no edit screen today; they can still be given bells through a date override.
5. Adding or deleting a period in a day type, deleting a day type, and adding or deleting date overrides each take a history snapshot first, as weekday edits do now.

Anything that writes periods into a weekday sets that weekday back to "Its own periods", so the new periods are never hidden behind a day type: "Copy from…" into a weekday, importing a version `2` code or link, and restoring a snapshot saved by v1.1.1 or earlier. In those three cases day types and date overrides are kept.

### Calendar (Pro)

1. The Schedule tab gains a "Calendar" row that opens a list of date overrides, soonest first. Past overrides are hidden.
2. "Add Date" lets the user pick one date or a start and end date, then choose "No school" or a day type, with an optional label. A range is stored and listed as one entry per date; each is edited or deleted on its own.
3. "Add Public Holidays" opens a country picker. The device's region is preselected. Confirming adds that country's nationwide public holidays from today through the same date twelve months later as "No school" entries labelled with the holiday's name. Dates are the ones the bundled data gives, including observed dates where it has them. If the bundled data ends before twelve months, the import stops where the data ends and the result alert adds "Holiday data ends {date}." The screen states: "Public holidays only. Add school breaks and teacher workdays yourself."
4. Each override can be edited or deleted. Editing an imported entry turns it into a hand-made one. "Remove Imported Holidays" deletes every entry that is still marked as imported and leaves hand-made entries alone.

### Which bells ring on a date

For a given date, in order:

1. If the user is not Pro: the weekday's own periods. Stop.
2. If the date has an override: "No school" means no bells; a day type means that day type's periods.
3. Otherwise, if the weekday points at a day type: that day type's periods.
4. Otherwise: the weekday's own periods.

A date holds at most one override. An entry made by hand replaces an imported holiday on that date. An import never replaces an existing entry. "Mute today" silences the result of the above, as it does now.

The Today screen shows which rule applied under the date: the day type's name, or "No school" followed by the label when there is one (for example "No school — Thanksgiving Day"). On a "No school" date the Today screen shows no periods and no countdown.

### Per-period options (Pro)

The period editor gains three controls:

- "Sound": "Default" or any sound. When set, all bells for that period (start, warning, end) use it instead of the Settings sounds.
- "Extra warning": off, or 1–15 minutes before the period ends. It is independent of the period's existing "warning before end" switch: it rings whether that switch is on or off. It uses the warning sound, and its notification body follows the existing wording, "{n} minutes left in {label}" ("1 minute left in {label}"). The Today countdown counts it as a bell.
- "Colour": "None" or one of eight fixed colours. The colour shows as a swatch beside the period's label on the Today screen (`PeriodRow`) and in the Schedule tab's day previews. The existing bar that marks the active period is unchanged.

### Sounds

Eighteen sounds are added to the existing twelve, for thirty in total. The sound pickers in Settings and in the period editor group all thirty under four headings: "Bells", "Chimes", "Alarms", "Fun". The eighteen new sounds are locked for free users. Tapping a locked sound still plays its preview, then opens the Pro screen instead of selecting it.

### Sharing

- When there is nothing Pro to send, the app produces the same version `2` code and link it does today, so people still on v1.1.1 can import it. That is always the case for a free user, including one whose Pro was refunded, and for a Pro user with no day types, no date overrides and no per-period options.
- Otherwise a Pro user's share link carries the weekday periods, day types, weekday-to-day-type choices, per-period options, and all date overrides, in version `3`.
- The QR code carries the same as the link except date overrides, which are left out to keep the code scannable. Under the code the Share screen states: "Calendar dates are only included in Share Link."
- A Pro user who imports version `3` gets everything it carries, after the existing "This will replace your current schedule." confirmation. A QR import, having no dates, leaves the importer's existing date overrides in place; a link import replaces them.
- A free user who imports version `3` gets a regular week only: each weekday's periods as they would ring with no date override applied (a weekday pointing at a day type receives that day type's periods). Per-period options are dropped. The alert that today reads "Imported!" / "Schedule has been imported successfully." instead reads "Imported!" / "Imported the weekly schedule. Day types and calendar dates need CourseBell Pro."
- QR codes and links made by v1.1.1 and earlier still import.
- Day type names, period labels and date labels can contain any character, including `|`, `;`, `,` and `:`, and survive sharing unchanged.

## Data and interfaces

New and changed data. Names are suggestions; the shapes are the requirement.

- **Day type**: id, name, ordered periods (the existing `Period` shape).
- **Weekday choice**: for each of Monday to Friday, either "own periods" or a day type id.
- **Date override**: date (`YYYY-MM-DD`, local), kind (`no-school` or `day-type`), day type id when kind is `day-type`, optional label, source (`manual` or `holiday`).
- **Period** gains three optional fields: sound override (a sound id), extra warning minutes (1–15), colour (one of eight palette ids). Absent means current behaviour.
- **Sound ids**: eighteen new ids added to `BELL_SOUND_IDS` in `src/types.ts`, each with a `.wav` in `assets/sounds/` and an entry in `app.json`. New ids use lowercase letters, digits and underscores only.
- **Schedule snapshot** (history): extended to capture day types, weekday choices and date overrides alongside `days`, so "Restore" brings back the whole picture. Snapshots saved by earlier versions restore `days`, set every weekday back to "Its own periods", and leave day types and date overrides as they are.
- **Pro status**: one question the rest of the app asks, "is Pro unlocked?", with three answers: yes, no, unknown. Unknown is treated as the last known answer; with no last known answer it is treated as no. No screen or store talks to the App Store directly.
- **Store product**: one non-consumable, product id `app.coursebell.pro`, Family Sharing enabled, US price $4.99.
- **Share format**: a new version `3` of the string in `src/lib/qr-codec.ts`. The decoder accepts versions `2` and `3`.
- **Holiday data**: bundled in the app. No network request is made to fetch holidays.

Extend, do not replace:

- The existing `@classhop/days` storage value keeps its current shape and meaning. New data is stored alongside it. An existing user's schedule is byte-for-byte unchanged after updating.
- The existing period editor (`app/day/[dayOfWeek].tsx`) is reused for day types.
- `computeBellTimes` in `src/lib/bell-engine.ts` keeps working from a list of periods; choosing which periods apply to a date is new logic in front of it.

## Edge cases and failure modes

- **Purchase cancelled**: the Pro screen stays as it was. No message.
- **Purchase fails**: alert titled "Purchase Failed" with body "The purchase could not be completed. You have not been charged."
- **Store unreachable when opening the Pro screen**: the unlock button is disabled and reads "Store unavailable". "Restore Purchase" shows "Could not reach the App Store. Try again later."
- **Purchase pending approval (Ask to Buy)**: the Pro screen shows "Waiting for approval." Pro unlocks when the store reports approval, without the user repeating the purchase.
- **Offline after purchase**: Pro stays unlocked from the last known answer.
- **Reinstall or new device**: Pro is locked until "Restore Purchase" succeeds or the store reports the purchase on launch.
- **Refund or revoked Family Sharing**: Pro data stays stored but is not applied. Bells follow rule 1 of "Which bells ring on a date". Per-period sound, extra warning and colour are ignored. A Settings sound set to one of the eighteen Pro sounds plays the default for that bell type (`DEFAULT_BELL_SOUNDS`). The fallback applies only when a bell is scheduled or played; the stored selection is not overwritten. Buying again reapplies everything. Nothing is deleted.
- **Deleting a day type in use**: confirm with "“{name}” is used on {n} weekday(s) and {m} date(s). They will go back to their normal schedule." On confirm, those weekdays return to "Its own periods" and those date overrides are deleted.
- **Day type with no periods**: allowed. A date or weekday using it has no bells.
- **Duplicate day type name**: rejected with "A day type with that name already exists." Comparison ignores case and surrounding spaces.
- **Empty day type name**: the save button is disabled.
- **Date range that already has entries**: every existing entry in the range, hand-made or imported, is replaced after a confirmation "Replace {n} existing date(s)?", where `{n}` counts them all.
- **Import run twice**: dates that already have any override are skipped. The result alert reads "Added {a} holidays. Skipped {s} dates that already had an entry."
- **Country with no data**: the picker lists only countries the bundled data covers. If the device region is not among them, nothing is preselected.
- **Override changes for today while bells are scheduled**: today's notifications are rescheduled when the change is saved.
- **Extra warning equal to the global warning minutes, or not shorter than the period**: the extra warning is not scheduled, matching how the existing warning is skipped when it would fall before the period starts.
- **Share payload too large for a QR code**: the existing message "Schedule is too large to display as a QR code. Use Share Link instead." is shown. Today it appears only when the QR library fails to render; with day types in the payload a code can render yet be too dense to scan, so the message must also appear above a payload size the planner sets by testing on a device.
- **Version `3` code scanned by v1.1.1 or earlier**: that version shows its existing "Invalid QR Code" alert. Accepted.
- **Malformed version `3` data**: import is refused with the existing invalid-code alerts; nothing is partially imported.
- **Version `3` period naming a sound this version doesn't have** (one added in a later release): not malformed. The period imports with no sound of its own and rings the default.
- **Notification limit**: iOS keeps at most 64 pending notifications per app. Extra warnings add to the count. How many days ahead are scheduled belongs to the missed-bell fix; this feature must not cause any of today's bells to be dropped.

## Constraints

- iOS only for this release. Android is not shipped yet.
- Must not block Android: purchase state is reached only through the "is Pro unlocked?" question. New sound ids contain no hyphens, because Android resource names reject them. The twelve existing ids are hyphenated and will need renaming for Android; that rename is not part of this spec, and this rule only stops the list growing.
- No third-party service and no network calls other than the platform store. `PRIVACY.md` must remain true; add a short "Purchases" section stating that purchases are handled by the App Store and CourseBell receives no payment details.
- Holiday data must be usable offline, give nationwide public holidays for every country it offers, cover countries on every inhabited continent (the owner approves the final country list, see Open questions), and carry a licence that permits bundling in a paid, closed-distribution app. Attribution required by that licence is shown in Settings.
- Holiday names are shown in English. The app has no localization today.
- Everything free in v1.1.1 stays free: one schedule per weekday, the twelve existing sounds, the global warning, QR sharing, history, copy day, mute today.
- Stack stays Expo + React Native + Zustand + AsyncStorage. A purchase dependency is allowed; see Open questions.
- Testing: Jest unit tests in the existing style (`src/lib/__tests__`, `src/store/__tests__`, `app/(tabs)/__tests__`) for date resolution, the version `3` codec, stores, and locked/unlocked rendering, with the store mocked under `__mocks__/`. The real purchase flow is verified by hand in the App Store sandbox. `npm test` and `npx tsc --noEmit` pass.

## Acceptance criteria

Automated (each is a Jest test; `npm test` exits 0):

1. Given a free user with day types, weekday choices and overrides stored, when periods are resolved for any date, then the result is that weekday's own periods.
2. Given a Pro user and a date with a `no-school` override, resolution returns no periods.
3. Given a Pro user and a date with a `day-type` override, resolution returns that day type's periods, even when the weekday points at a different day type.
4. Given a Pro user, no override, and a weekday pointing at a day type, resolution returns the day type's periods; with "own periods" it returns the weekday's periods.
5. Given an imported holiday on a date, when a hand-made entry is saved for that date, then one override remains and its source is `manual`. Given a hand-made entry, when an import covers that date, then the entry is unchanged and the import reports it as skipped.
6. Given a day type used by 2 weekdays and 3 date overrides, when it is deleted, then both weekdays are "own periods" and the 3 overrides are gone.
7. Given a period with a sound override, `computeBellTimes`-derived notifications for that period all use that sound; without Pro they use the Settings sounds.
8. Given a period with extra warning 10 and global warning 2 on a 50-minute period with "warning before end" on, two warning notifications are produced, at 10 and 2 minutes before the end. With "warning before end" off, one is produced, at 10. Given extra warning equal to the global warning and the switch on, one is produced. The Today countdown's next bell is the extra warning when it is the soonest.
9. `BELL_SOUND_IDS` has 30 entries; every id has a file in `assets/sounds/` and an entry in `app.json`; the 18 new ids match `^[a-z0-9_]+$`.
10. A version `3` string round-trips day types, weekday choices, per-period options and overrides, including a day type named `A|B; Day: 1` and an override labelled `Martin Luther King, Jr. Day`. A version `2` string still decodes to the same result as in v1.1.1.
11. Decoding a version `3` string as a free user yields seven `DaySchedule` entries with day types flattened into Monday to Friday, no per-period options, and a flag that Pro content was dropped.
12. Given AsyncStorage containing only a v1.1.1 `@classhop/days` value, after loading the stores that value is unchanged and resolution for every weekday matches v1.1.1.
13. With Pro status "no", the Settings row reads "Unlock", the 18 new sounds render locked, the Day Types and Calendar controls render locked, each period card shows one locked "Pro options" row, and no "Uses" control is rendered. With "yes", the row reads "Unlocked" and nothing renders locked.
14. With Pro status "unknown" and a last known answer of "yes", Pro features are unlocked. With "unknown" and no last known answer, they are locked.
15. A snapshot taken with day types and overrides present restores them. A v1.1.1-shaped snapshot restores `days`, sets every weekday to "own periods", and leaves day types and overrides untouched.
16. Encoding for a free user, and for a Pro user with no day types, overrides or per-period options, produces a string beginning `2|` that is identical to what v1.1.1's `encodeSchedule` produces for the same input.
17. The encoded QR payload for a Pro user with date overrides contains no date overrides; the link payload contains them.
18. Given a weekday that uses a day type, after `copyDay` into it, or after importing a version `2` string, that weekday is "own periods" and resolution returns the new periods.
19. Given a Pro user whose stored Settings sound is one of the 18 Pro sounds, when Pro status becomes "no", scheduled notifications use `DEFAULT_BELL_SOUNDS` for that bell type and the stored setting is unchanged.
20. Given a Pro user, a `day-type` override for today, and notifications enabled, `scheduleBellNotifications` schedules that day type's bells; with a `no-school` override for today it schedules none.
21. Given today is 2027-01-01 and country United States, the holiday import includes an entry dated 2027-11-25 of kind `no-school` and source `holiday`. Running the import again adds nothing and reports every date as skipped.

Manual, in the App Store sandbox on a device or simulator with a StoreKit configuration:

22. Open Settings → "CourseBell Pro". The button shows a localized price. Buy. The screen shows "Pro unlocked. Thank you!" and "Add Day Type" works without relaunching.
23. Start a purchase and cancel the sheet. The Pro screen is unchanged and no alert appears.
24. After buying, delete and reinstall the app, open the Pro screen and, if it does not already read "Unlocked", tap "Restore Purchase". Pro is unlocked, and a tap on "Restore Purchase" shows "Pro restored."
25. With a sandbox account that never bought, tap "Restore Purchase". The screen shows "No previous purchase found for this Apple ID."
26. Buy, enable Airplane Mode, force-quit and relaunch. Pro is still unlocked.
27. Refund the sandbox purchase. Day types and calendar entries are still listed but locked, and today's bells are the weekday's own periods. Buy again; the day types apply again.
28. With Ask to Buy enabled in the StoreKit configuration, start a purchase. The screen shows "Waiting for approval." Approve it; Pro unlocks without buying again.
29. As Pro, create "Early Release" with one period starting two minutes from now, assign it to today's date in Calendar, and lock the device. The Today screen showed "Early Release", and the start bell rings on time.
30. As Pro with device region United States, "Add Public Holidays" preselects United States.
31. Share from a Pro device that has a day type to a free device by QR. The free device shows "Imported the weekly schedule. Day types and calendar dates need CourseBell Pro."
32. Share by QR from this build as a free user to a device running v1.1.1. The import succeeds.
33. Update a v1.1.1 install that has a schedule to this build. The schedule, sounds and settings are as they were, and bells ring at the same times.

## Decisions

| Decision | Choice | Why | Decided by |
| --- | --- | --- | --- |
| Paid model | One-time unlock, no subscription | Offline app, no running costs; a subscription would draw bad reviews | User |
| Tiers | Single Pro | Features do not split cleanly by audience; two products double the purchase work | User (agreed with recommendation) |
| Missed-bell fix | Separate release, already in progress | Reliability stays free and ships first | User |
| Schedule model | Named day types assigned to weekdays or dates | Early release and assemblies are single days, not weeks | User |
| A/B days | Fixed only | Rotating needs a start date and holiday awareness | User |
| Holidays | Country defaults plus hand-made entries | Gives a head start; users add school breaks | User |
| Holiday coverage | All countries at launch | Users are worldwide | User |
| Custom sounds | Dropped | Format conversion, storage and Android channels make it costly | User (raised the concern) |
| Rule order | Hand-made date, then holiday, then weekday | Most specific wins | User |
| Existing week | Left as is; Pro adds to it | No existing schedule changes on update | User |
| Deleting a day type in use | Warn with counts, revert to normal schedule | Avoids silent bell changes | User |
| After a refund | Keep data, stop applying it | Nothing is lost if they buy again | User |
| Dark mode | Free, separate change | Charging for it annoys users | User |
| Themes | Pro, in a later update | User: themes are paid. Agent: later, because they depend on the dark-mode rework | User / agent default |
| First-release contents | Purchase, day types, calendar, per-period options, sounds | Proposed and not changed | Agent default |
| Main buyer | Teachers | Proposed and not changed | Agent default |
| Price | $4.99 US | Proposed and not changed | Agent default |
| Platforms | iOS only | Android is unreleased | Agent default |
| Family Sharing | On | Covers students through a parent's purchase | Agent default |
| Product id | `app.coursebell.pro` | Follows the bundle id | Agent default |
| Sound count | 18 new, 30 total | User asked what makes sense; 30 extra makes an unwieldy list | Agent default |
| Per-period options | Sound override, extra warning (1–15 min), colour (8) | Proposed and not changed; range mirrors the Settings stepper | Agent default |
| Free user view | Locked in place, tap opens Pro screen | Proposed and not changed | Agent default |
| Free user scanning a Pro code | Flattened weekly schedule plus a note | Proposed and not changed | Agent default |
| Regional holidays | Nationwide only | Proposed and not answered | Agent default |
| Import range | Today through twelve months ahead, re-runnable | Proposed and not answered | Agent default |
| `entitlements` library | Optional; planner decides | Built for Trash Day Rush, not required here | User |
| Share version for non-Pro content | Still version `2` | Free sharing keeps working with people on v1.1.1 | Agent default |
| Calendar dates in QR codes | Left out; link only | A year of dates makes a code too dense to scan | Agent default |
| Free-user upsell in the period editor | One locked "Pro options" row per period; no "Uses" control | Three locked controls per period is too much | Agent default |
| Writes into a weekday that uses a day type | Weekday returns to "Its own periods"; day types and dates kept | New periods would otherwise be hidden | Agent default |
| Extra warning vs "warning before end" switch | Independent | It is its own setting | Agent default |
| Date ranges | Stored and edited as one entry per date | Keeps "one override per date" simple | Agent default |
| Period colour display | Swatch beside the label; active bar unchanged | The bar already means "active" | Agent default |
| History snapshots | Include Pro data | Restore would otherwise leave weekdays pointing at missing day types | Agent default |

## Open questions

1. **Purchase implementation (planner).** The owner's `entitlements` library (catalog file, JS client with offline cache and refund handling, used by Trash Day Rush) is optional: use it only if it saves work. Its native plugin is Capacitor-only, so using it means writing a React Native adapter. The alternative is an off-the-shelf store library used directly. Either must talk to StoreKit and, later, Play Billing with no third-party service.
2. **Store library (planner).** Whichever route is chosen, the library that reaches StoreKit from Expo SDK 57 is unverified. `expo-iap` and `react-native-iap` are the candidates.
3. **Holiday dataset (planner, then owner).** Must meet the offline, coverage and licence constraints. Not yet selected; licence and bundle size need checking. The owner approves the resulting country list before release, since "all countries" can only mean the countries the chosen data covers.
4. **The eighteen sounds (owner).** Names, and which of the four headings each of the thirty sounds sits under.
5. **The eight period colours (owner or planner).** Exact palette, legible on the current light background and later in dark mode.
6. **Price in other currencies (owner).** Apple's equivalents for the $4.99 tier, or custom prices.

## Existing code touched

| File | Change |
| --- | --- |
| `src/types.ts` | Extended: new sound ids, optional `Period` fields, new day type / override types, wider snapshot |
| `src/store/schedule-store.ts` | Extended: day types, weekday choices, overrides, snapshots. `@classhop/days` shape unchanged |
| `src/store/settings-store.ts` | Extended: sound validation covers new ids and the locked fallback |
| `src/lib/bell-engine.ts` | Extended: per-period sound and extra warning; takes resolved periods for the date |
| `src/lib/qr-codec.ts` | Extended: version `3` encode/decode; version `2` decode kept |
| `app/(tabs)/index.tsx` | Extended: resolves today's periods through the new rules; shows day type or "No school"; countdown includes the extra warning |
| `app/(tabs)/schedule.tsx` | Extended: "Day Types" section, "Calendar" row, colour swatch in day previews |
| `app/(tabs)/settings.tsx` | Extended: "CourseBell Pro" row, grouped and locked sounds, holiday data attribution |
| `app/(tabs)/share.tsx`, `app/import.tsx` | Extended: version `3`, free-user note |
| `app/day/[dayOfWeek].tsx` | Extended: "Uses" control, per-period options; reused for day types |
| `app/history.tsx` | Extended: restores wider snapshots |
| `src/components/PeriodRow.tsx` | Extended: colour accent |
| `app.json`, `assets/sounds/`, `scripts/generate-sounds.py` | Extended: eighteen new sounds |
| `PRIVACY.md` | Extended: "Purchases" section |
| `__mocks__/` | New mock for the store |
| New | Pro screen, calendar screen, date resolution module, Pro status store, bundled holiday data |
| `.github/workflows/release.yml` | Left alone |
