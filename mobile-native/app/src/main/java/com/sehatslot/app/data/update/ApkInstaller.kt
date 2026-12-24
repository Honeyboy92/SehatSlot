package com.sehatslot.app.data.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import java.io.File

sealed interface InstallLaunch {
    object Started : InstallLaunch
    /** Android 8+ requires the user to explicitly allow "install unknown apps" for this app first. */
    data class NeedsUnknownSourcesPermission(val settingsIntent: Intent) : InstallLaunch
    data class Failed(val message: String) : InstallLaunch
}

/**
 * Requirement #7: install through Android's own supported package-installer flow (ACTION_VIEW on
 * a content:// URI with the APK mime type) - this is always an in-place UPGRADE, never an
 * uninstall/reinstall, as long as package name and signing certificate match (enforced by
 * ApkVerifier beforehand, and by the OS itself which refuses a mismatched-signature "update").
 * The system installer always shows its own confirmation UI - this class only launches it; it
 * never silently installs anything.
 */
class ApkInstaller(private val context: Context) {

    fun canInstallUnknownApps(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.packageManager.canRequestPackageInstalls()

    fun unknownSourcesSettingsIntent(): Intent =
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))

    fun launchInstall(file: File): InstallLaunch {
        if (!canInstallUnknownApps()) {
            return InstallLaunch.NeedsUnknownSourcesPermission(unknownSourcesSettingsIntent())
        }
        return try {
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION
            }
            context.startActivity(intent)
            InstallLaunch.Started
        } catch (e: Exception) {
            InstallLaunch.Failed("Could not open the system installer: ${e.message ?: "unknown error"}")
        }
    }
}
