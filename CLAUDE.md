# CourseBell

Expo + React Native app for scheduling school bell notifications.

## Project Structure

- `app/` — Expo Router screens (`(tabs)/`, `day/`, `onboarding.tsx`)
- `src/components/` — shared UI components
- `src/lib/` — pure logic (`bell-engine.ts`, `time-utils.ts`, `qr-codec.ts`)
- `src/store/` — Zustand stores (`schedule-store.ts`, `settings-store.ts`)
- `src/types.ts` — shared types
- `src/theme.ts` — colors, spacing, typography
- `__mocks__/` — Jest manual mocks for native modules

## Commands

```bash
npm test              # run all tests
npm run test:watch    # watch mode
npm run ios           # run on iOS simulator
npm run start         # start Expo dev server
```

## Releases

Merging a version bump to `main` ships it. `main` is protected, so the bump lands
through a pull request; when it merges, `.github/workflows/release.yml` builds on
a macOS runner (`expo prebuild` + `xcodebuild` with automatic signing via the App
Store Connect API key), uploads to TestFlight with `altool`, then tags the merge
commit `app-vX.Y.Z` and creates the GitHub Release with generated notes. Iterate
locally with `npm run ios`; the TestFlight build always comes from the cloud.

```bash
npm run release -- patch   # or major / minor — bumps package.json and app.json and commits
```

```bash
git branch release/vX.Y.Z && git branch -f main origin/main
```

```bash
git checkout release/vX.Y.Z && git push -u origin release/vX.Y.Z
```

```bash
gh pr create --title "release: vX.Y.Z" --body "Version bump." && gh pr merge --squash --delete-branch
```

Do not push the tag yourself after merging; the workflow creates it. A push to
`main` that changes `app.json` (or the workflow) runs the release, which skips
when `app-vX.Y.Z` already exists. The three version fields must match or the
run fails. Runs are serialized, and tags the workflow creates do not trigger a
second run.

To ship the current `main` version by hand (for example after a failed run),
dispatch the workflow; it skips if the version is already tagged:

```bash
gh workflow run release.yml --ref main
```

Pushing an `app-vX.Y.Z` tag yourself still builds and uploads, as before, but
creates no GitHub Release; it skips if the workflow already shipped that version.

To exercise the pipeline without shipping a build, dispatch the workflow with
`validate_only` — it runs the same steps on any branch but asks App Store Connect
to validate the binary instead of accepting it, and creates no tag:

```bash
gh workflow run release.yml --ref main -f validate_only=true
```

### Signing

The app is owned by the **Spears Software LLC** team (`8699D47AJD`) in App Store
Connect; the workflow pins that ID. Signing is automatic — `-allowProvisioningUpdates`
plus the API key lets Xcode provision the profile and use the team's cloud-managed
distribution certificate, so no certificate or profile secrets are stored. The
required secrets are `APP_STORE_CONNECT_API_KEY` (base64 of the `.p8`),
`APP_STORE_CONNECT_KEY_ID` (the bare 10-character ID), and
`APP_STORE_CONNECT_ISSUER_ID`. The key must belong to the same team that owns
the app, or uploads fail with confusing errors about bundle IDs and profiles.
