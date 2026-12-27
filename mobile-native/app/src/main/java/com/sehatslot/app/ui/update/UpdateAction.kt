package com.sehatslot.app.ui.update

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.*
import com.sehatslot.app.BuildConfig
import com.sehatslot.app.data.update.UpdateState

internal val LocalUpdates = staticCompositionLocalOf<UpdateViewModel> { error("Update service missing") }

@Composable
fun UpdateAction(fullLabel: Boolean = false) {
    if (!BuildConfig.DEBUG) {
        val context = androidx.compose.ui.platform.LocalContext.current
        val openStore = {
            val url = "https://play.google.com/store/apps/details?id=" + BuildConfig.APPLICATION_ID
            try {
                context.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)))
            } catch (_: android.content.ActivityNotFoundException) {
                android.widget.Toast.makeText(context,"No browser or Play Store available",android.widget.Toast.LENGTH_LONG).show()
            }
        }
        if (fullLabel) TextButton(onClick = openStore) { Text("Check for Updates on Google Play") }
        else IconButton(onClick = openStore) { Icon(Icons.Filled.Refresh, "Check for Updates on Google Play") }
        return
    }
    val vm = LocalUpdates.current
    val state by vm.state.collectAsState()
    var requested by remember { mutableStateOf(false) }
    val busy = state is UpdateState.Checking || state is UpdateState.Downloading || state is UpdateState.Verifying
    val check = { requested = true; vm.checkForUpdate(); Unit }
    if (fullLabel) {
        TextButton(onClick = check, enabled = !busy) {
            Text(if (busy) "Checking…" else "Check for Updates")
        }
    } else {
        IconButton(onClick = check, enabled = !busy) {
            Icon(Icons.Filled.Refresh, contentDescription = "Check for Updates")
        }
    }
    LaunchedEffect(state) {
        if (state is UpdateState.Error || state is UpdateState.Available) requested = false
    }
    if (requested && (state is UpdateState.UpToDate || state is UpdateState.AheadOfFeed)) {
        AlertDialog(
            onDismissRequest = { requested = false },
            title = { Text("SehatSlot "+BuildConfig.VERSION_NAME) },
            text = { Text(if (state is UpdateState.AheadOfFeed)
                "This build is newer than the published update channel. No compatible update is listed."
                else "You’re up to date.") },
            confirmButton = { TextButton(onClick = { requested = false }) { Text("Done") } }
        )
    }
}
