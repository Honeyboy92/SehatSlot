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

**Keep the same signing key.** The direct-download QA channel through build 26 uses the original local QA certificate.
The Play production signing process must be planned separately. Do not rotate keys for existing installations.

## 2. Build and verify

Run the release unit tests and assemble the release variant with the existing local QA signing configuration outside version control.
Confirm the package, higher version code, non-debuggable flag and matching certificate using Android Build Tools.
CI debug artifacts are for testing only. They use a different signing key and must not enter the update channel.

## 3. Publish the verified APK

Upload the signed APK as a versioned GitHub release asset. Download it and compare its SHA-256 with the local file before changing the manifest.

## 4. Update the manifest

Edit `mobile-native/update/manifest.json`:
```json
{
  "versionCode": <the new versionCode>,
  "versionName": "<the new versionName>",
  "apkUrl": "https://github.com/Honeyboy92/SehatSlot/releases/download/<release-tag>/SehatSlot-<versionCode>.apk",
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
