package com.sehatslot.app.data.update

import kotlinx.serialization.Serializable

/**
 * Shape of the HTTPS-hosted update manifest (see mobile-native/update/manifest.json and
 * RELEASING.md). This is the ONLY place a release's download location/version is read from - the
 * app never hardcodes a GitHub Release URL, so publishing a new build only means editing this
 * JSON file, not touching app code (condition #14).
 */
@Serializable
data class UpdateManifest(
    val versionCode: Int,
    val versionName: String,
    val apkUrl: String,
    val releaseNotes: String,
    val mandatory: Boolean = false,
    /** Any installed versionCode below this is treated as mandatory-to-update, regardless of the `mandatory` flag above. */
    val minSupportedVersionCode: Int = 0,
    /** SHA-256 of the exact APK file at apkUrl, lowercase hex. Checked after download, before install. */
    val sha256: String,
    /** Expected applicationId - checked against the downloaded APK as an extra guard against a tampered manifest. */
    val packageName: String = "com.sehatslot.app",
)
