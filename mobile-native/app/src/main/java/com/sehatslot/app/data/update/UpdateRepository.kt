package com.sehatslot.app.data.update

import android.content.Intent
import java.io.File
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * UI-facing state for the whole check -> download -> verify -> (user confirms) -> install flow.
 * Deliberately distinguishes automated steps (Checking/Available/Downloading/Verifying - all run
 * without asking anything) from the install step, which always needs the user to tap "Update Now"
 * first and then confirm in the system installer dialog (condition: distinguish auto-check/download
 * from install, which needs user confirmation).
 */
sealed interface UpdateState {
    object Idle : UpdateState
    object Checking : UpdateState
    object UpToDate : UpdateState
    object AheadOfFeed : UpdateState
    data class Available(val manifest: UpdateManifest, val mandatory: Boolean) : UpdateState
    data class Downloading(val progress: DownloadProgress) : UpdateState
    object Verifying : UpdateState
    data class ReadyToInstall(val file: File, val mandatory: Boolean) : UpdateState
    data class NeedsUnknownSourcesPermission(val settingsIntent: Intent, val file: File, val mandatory: Boolean) : UpdateState
    data class Error(val message: String, val mandatory: Boolean = false) : UpdateState
}

class UpdateRepository(
    private val currentVersionCode: Int,
    private val fetcher: UpdateManifestFetcher,
    private val downloader: ApkDownloader,
    private val verifier: ApkVerifier,
    private val installer: ApkInstaller,
) {
    private val _state = MutableStateFlow<UpdateState>(UpdateState.Idle)
    val state: StateFlow<UpdateState> = _state.asStateFlow()

    /** Used by both the silent launch-time check and the manual "Check for Updates" button. */
    suspend fun checkForUpdate() {
        val previous = _state.value
        if (previous is UpdateState.Checking || previous is UpdateState.Downloading || previous is UpdateState.Verifying) return
        if (!_state.compareAndSet(previous, UpdateState.Checking)) return
        val manifestResult = fetcher.fetch()
        val manifest = manifestResult.getOrElse {
            _state.value = UpdateState.Error(it.message ?: "Could not check for updates. Please try again later.")
            return
        }
        val decision = VersionComparator.decide(currentVersionCode, manifest)
        _state.value = when {
            decision.updateAvailable -> UpdateState.Available(manifest, decision.mandatory)
            manifest.versionCode < currentVersionCode -> UpdateState.AheadOfFeed
            else -> UpdateState.UpToDate
        }
    }

    /** Called when the user taps "Update Now". Downloads, verifies, then stops and waits for the user to confirm install. */
    suspend fun downloadAndVerify(manifest: UpdateManifest, mandatory: Boolean) {
        val result = downloader.download(manifest.apkUrl) { progress ->
            _state.value = UpdateState.Downloading(progress)
        }
        when (result) {
            is DownloadResult.Failure -> _state.value = UpdateState.Error(result.message, mandatory)
            is DownloadResult.Success -> {
                _state.value = UpdateState.Verifying
                when (val v = verifier.verify(result.file, manifest.sha256, manifest.packageName)) {
                    is VerificationResult.Rejected -> {
                        result.file.delete()
                        _state.value = UpdateState.Error(v.reason, mandatory)
                    }
                    VerificationResult.Ok -> promptInstall(result.file, mandatory)
                }
            }
        }
    }

    private fun promptInstall(file: File, mandatory: Boolean) {
        when (val launch = installer.launchInstall(file)) {
            is InstallLaunch.NeedsUnknownSourcesPermission ->
                _state.value = UpdateState.NeedsUnknownSourcesPermission(launch.settingsIntent, file, mandatory)
            InstallLaunch.Started -> _state.value = UpdateState.ReadyToInstall(file, mandatory)
            is InstallLaunch.Failed -> _state.value = UpdateState.Error(launch.message, mandatory)
        }
    }

    /** Call again after the user returns from the "allow unknown sources" settings screen. */
    fun retryInstall(file: File, mandatory: Boolean) = promptInstall(file, mandatory)

    fun dismiss() {
        if (_state.value !is UpdateState.Downloading && _state.value !is UpdateState.Verifying) {
            _state.value = UpdateState.Idle
        }
    }
}
