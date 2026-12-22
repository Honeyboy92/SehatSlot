# SehatSlot Android app

This is a thin native (Capacitor) wrapper around the live site at
https://sehatslot.vercel.app. It is **not** a separate copy of the app - it loads the
real, live site inside a native Android shell, so every feature (booking, live queue,
payments, doctor/accountant/receptionist/refund-team/admin/founder dashboards, QR
scanning) works exactly as it does on the website, and always reflects whatever is
currently deployed. You do **not** need to rebuild this app when the website's
features or content change - only when you want to change the app's name, icon, or
package id.

## Getting the APK (no local Android setup needed)

The actual Android SDK / build tools cannot be installed inside the assistant's
sandbox (Google only distributes them from servers the sandbox cannot reach), so the
APK is built by **GitHub Actions** instead, which already has everything needed:

1. Go to the repo on GitHub -> the **Actions** tab -> **"Build Android APK"** in the
   left sidebar -> **"Run workflow"** (top right) -> **Run workflow**.
   (It also runs automatically whenever something in `mobile/` changes on `main`.)
2. Wait about 3-5 minutes for it to finish (green check).
3. Download the APK either from:
   - the finished run's **Artifacts** section ("SehatSlot-debug-apk"), or
   - the repo's **Releases** page (a new release `mobile-<run number>` is created
     automatically with `SehatSlot.apk` attached - easiest for sharing a direct link).
4. Copy the APK to an Android phone and open it. Since it isn't from the Play Store,
   Android will ask to allow "install from this source" once - allow it, then install.

This is a debug-signed build (fine for sideloading/testing). For a Play-Store-ready
release build you'd add a real signing keystore as a GitHub secret and switch the
workflow to `assembleRelease` - ask for that if you want to publish it on the Play
Store later.

## Local development (only if you have Android Studio / the Android SDK yourself)

```
cd mobile
npm install
npx cap sync android
npx cap open android   # opens Android Studio
```

## Changing app name / icon / package id

- App name: `mobile/android/app/src/main/res/values/strings.xml` (`app_name`)
- Icon: PNGs under `mobile/android/app/src/main/res/mipmap-*` (`ic_launcher*.png`)
  and the background color in `mobile/android/app/src/main/res/values/ic_launcher_background.xml`
- Package id / URL it loads: `mobile/capacitor.config.json`
