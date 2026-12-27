package com.sehatslot.app.ui.settings

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.sehatslot.app.BuildConfig
import com.sehatslot.app.data.update.UpdateState
import com.sehatslot.app.ui.update.UpdateViewModel

/**
 * Minimal Settings screen - intentionally just enough to host requirement #2 ("Check for
 * Updates" must also be reachable manually, not only at launch). A full per-role Settings screen
 * is Phase 3 scope and is not implemented here.
 */
@Composable
fun SettingsScreen(updateVm: UpdateViewModel, onBack: () -> Unit) {
    val state by updateVm.state.collectAsState()

    Column(Modifier.fillMaxSize().padding(24.dp)) {
        TextButton(onClick = onBack) { Text("← Back") }
        Spacer(Modifier.height(16.dp))
        Text("Settings", style = MaterialTheme.typography.headlineSmall)
        Spacer(Modifier.height(24.dp))

        Text("App version", style = MaterialTheme.typography.labelLarge)
        Text("${BuildConfig.VERSION_NAME} (build ${BuildConfig.VERSION_CODE})")
        Spacer(Modifier.height(16.dp))

        Button(onClick = { updateVm.checkForUpdate() }, enabled = state !is UpdateState.Checking) {
            Text(if (state is UpdateState.Checking) "Checking…" else "Check for Updates")
        }
        if (state is UpdateState.AheadOfFeed) {
            Text("This build is newer than the published update channel.")
        }
        if (state is UpdateState.UpToDate) {
            Spacer(Modifier.height(8.dp))
            Text("You're on the latest version.", style = MaterialTheme.typography.bodySmall)
        }
    }
}
