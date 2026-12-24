# Publishing a new SehatSlot Android release

The app never hardcodes a release URL. Every installed app reads one JSON file
(`UPDATE_MANIFEST_URL` in `app/build.gradle.kts`, currently
`mobile-native/update/manifest.json` on `main`, served via
`raw.githubusercontent.com`) to learn whether a newer build exists. Publishing
a release means: build it, then point that one file at it.

## 1. Bump the version

In `app/build.gradle.kts`:
```kotlin
versionCode = <previous + 1>   // must always increase - this is what update checks compare
versionName = "<human-readable name>"
```

**Keep the same signing key.** This project currently ships debug-signed
builds (`assembleDebug`) for CI-based testing. Before a real production
release, add a release keystore and sign with it - but once you do, every
future release **must** use that same keystore. `ApkVerifier` in the app
checks the new APK's signing certificate against the *currently installed*
app's certificate and refuses to let the system installer proceed if they
differ, so a signing-key change requires users to manually uninstall and
reinstall (and will lose local data) - avoid this except for a deliberate,
communicated key rotation.

## 2. Build it

Push to `main` touching `mobile-native/**` (or run the workflow manually):
GitHub Actions (`.github/workflows/android-native-ci.yml`) builds the debug
APK, runs the unit tests, and if both pass:
- uploads `app-debug.apk` as a workflow artifact, and
- publishes it as a GitHub Release asset tagged `native-mobile-<run_number>`.

Get the release's asset URL:
```
https://github.com/Honeyboy92/SehatSlot/releases/download/native-mobile-<N>/app-debug.apk
```

## 3. Compute the SHA-256 the app will check

```bash
curl -sL -o app-debug.apk "https://github.com/Honeyboy92/SehatSlot/releases/download/native-mobile-<N>/app-debug.apk"
sha256sum app-debug.apk
```

## 4. Update the manifest

Edit `mobile-native/update/manifest.json`:
```json
{
  "versionCode": <the new versionCode>,
  "versionName": "<the new versionName>",
  "apkUrl": "https://github.com/Honeyboy92/SehatSlot/releases/download/native-mobile-<N>/app-debug.apk",
  "releaseNotes": "<what changed, shown in the in-app update dialog>",
  "mandatory": false,
  "minSupportedVersionCode": <lowest versionCode still allowed to run without forcing an update>,
  "sha256": "<from step 3>",
  "packageName": "com.sehatslot.app"
}
```

Set `"mandatory": true`, or raise `minSupportedVersionCode` to this release's
`versionCode`, for a security fix that every installed app must take -
either one makes the in-app update dialog non-dismissible until the user
updates.

Commit and push just this file. Within a few minutes (`raw.githubusercontent.com`'s
CDN cache), every installed app's next launch-time or manual update check
will see the new version, show the release notes, and offer "Update Now".

## How the client verifies an update before installing it

1. Downloads the APK from `apkUrl` with a visible progress bar.
2. Re-hashes the downloaded bytes and compares to the manifest's `sha256` -
   rejects on any mismatch (corrupted/tampered download).
3. Reads the downloaded APK's own package name and signing certificate(s)
   (`PackageManager.getPackageArchiveInfo`) and compares them to the
   *currently installed* app's package name and signing certificate(s) -
   rejects if either differs. This means even a compromised manifest
   pointing at a differently-signed APK cannot get installed over SehatSlot.
4. Only after both checks pass does it hand the file to Android's own
   package installer (`ACTION_VIEW` on a `FileProvider` URI) - which always
   shows its own confirmation screen. Nothing is installed silently, and
   because package name + signature are verified to match, Android performs
   an in-place **update**, never an uninstall - the user's session cookie
   and all local app data survive.
