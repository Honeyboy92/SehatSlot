package com.sehatslot.app.ui.update

import android.content.Intent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.sehatslot.app.data.update.UpdateState

/**
 * Shows itself whenever the ViewModel's state warrants it (requirement #4: version, release
 * notes, Update Now / Later - Later hidden for mandatory updates). Download/verify progress and
 * the final install handoff are all part of the same dialog so the user always sees what step
 * they're on; nothing installs without the user having tapped "Update Now" themselves.
 */
@Composable
fun UpdateDialogHost(vm: UpdateViewModel) {
    val state by vm.state.collectAsState()
    val context = LocalContext.current

    when (val s = state) {
        UpdateState.Idle, UpdateState.Checking, UpdateState.AheadOfFeed, UpdateState.UpToDate -> Unit

        is UpdateState.Available -> UpdateDialogShell(dismissible = !s.mandatory, onDismiss = { vm.dismiss() }) {
            Text("Update available", style = MaterialTheme.typography.titleLarge)
            Spacer(Modifier.height(4.dp))
            Text("Version ${s.manifest.versionName}", color = MaterialTheme.colorScheme.primary)
            Spacer(Modifier.height(12.dp))
            Text(s.manifest.releaseNotes, style = MaterialTheme.typography.bodyMedium)
            if (s.mandatory) {
                Spacer(Modifier.height(12.dp))
                Text("This update is required to keep using SehatSlot.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
            }
            Spacer(Modifier.height(20.dp))
            Row(horizontalArrangement = Arrangement.End, modifier = Modifier.fillMaxWidth()) {
                if (!s.mandatory) {
                    TextButton(onClick = { vm.dismiss() }) { Text("Later") }
                    Spacer(Modifier.width(8.dp))
                }
                Button(onClick = { vm.updateNow(s.manifest, s.mandatory) }) { Text("Update Now") }
            }
        }

        is UpdateState.Downloading -> UpdateDialogShell(dismissible = false, onDismiss = {}) {
            Text("Downloading update…", style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.height(16.dp))
            val pct = s.progress.percent
            if (pct >= 0) {
                LinearProgressIndicator(progress = { pct / 100f }, modifier = Modifier.fillMaxWidth())
                Spacer(Modifier.height(8.dp))
                Text("$pct%")
            } else {
                LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
            }
        }

        UpdateState.Verifying -> UpdateDialogShell(dismissible = false, onDismiss = {}) {
            Text("Verifying update…", style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.height(12.dp))
            Text("Checking the download's integrity and signing certificate before install.", style = MaterialTheme.typography.bodySmall)
            Spacer(Modifier.height(12.dp))
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
        }

        is UpdateState.ReadyToInstall -> UpdateDialogShell(dismissible = !s.mandatory, onDismiss = { vm.dismiss() }) {
            Text("Update verified", style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.height(8.dp))
            Text("The system installer has opened in a separate screen - please confirm the update there. Your login and app data are preserved; this is an in-place update, not a reinstall.")
        }

        is UpdateState.NeedsUnknownSourcesPermission -> UpdateDialogShell(dismissible = !s.mandatory, onDismiss = { vm.dismiss() }) {
            Text("Permission needed", style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.height(8.dp))
            Text("Android needs your permission to install updates from SehatSlot. Tap below, allow it, then come back and try again.")
            Spacer(Modifier.height(16.dp))
            Button(onClick = { context.startActivity(s.settingsIntent as Intent); vm.retryInstall(s.file, s.mandatory) }) {
                Text("Open settings")
            }
        }

        is UpdateState.Error -> UpdateDialogShell(dismissible = !s.mandatory, onDismiss = { vm.dismiss() }) {
            Text("Update problem", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.error)
            Spacer(Modifier.height(8.dp))
            Text(s.message)
            Spacer(Modifier.height(16.dp))
            Row(horizontalArrangement = Arrangement.End, modifier = Modifier.fillMaxWidth()) {
                if (!s.mandatory) { TextButton(onClick = { vm.dismiss() }) { Text("Dismiss") } ; Spacer(Modifier.width(8.dp)) }
                Button(onClick = { vm.checkForUpdate() }) { Text("Retry") }
            }
        }
    }
}

@Composable
private fun UpdateDialogShell(dismissible: Boolean, onDismiss: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    Dialog(onDismissRequest = { if (dismissible) onDismiss() }, properties = DialogProperties(dismissOnBackPress = dismissible, dismissOnClickOutside = dismissible)) {
        Surface(shape = MaterialTheme.shapes.large, tonalElevation = 4.dp) {
            Column(Modifier.padding(24.dp), content = content)
        }
    }
}
