package com.sehatslot.app.ui.settings

import android.content.Intent
import android.provider.Settings
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.sehatslot.app.BuildConfig
import com.sehatslot.app.ui.dashboard.SectionBar
import com.sehatslot.app.ui.update.UpdateAction

@Composable
fun SettingsScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    var error by remember { mutableStateOf(false) }
    Scaffold(topBar = { SectionBar("Settings", onBack) }) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text("Device controls", style = MaterialTheme.typography.titleMedium)
            OutlinedCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement=Arrangement.spacedBy(8.dp)) {
                    Text("Notifications",style=MaterialTheme.typography.titleMedium)
                    Text("Manage SehatSlot alerts and sounds in Android settings.")
                    OutlinedButton(onClick={
                        val intent=Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                            .putExtra(Settings.EXTRA_APP_PACKAGE,context.packageName)
                        error=runCatching { context.startActivity(intent) }.isFailure
                    }) { Text("Notification settings") }
                    HorizontalDivider()
                    Text("Privacy and permissions",style=MaterialTheme.typography.titleMedium)
                    Text("Review camera access for QR scanning and other app permissions.")
                    OutlinedButton(onClick={
                        val intent=Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            android.net.Uri.parse("package:" + context.packageName))
                        error=runCatching { context.startActivity(intent) }.isFailure
                    }) { Text("Manage permissions") }
                    if(error) Text("Open Settings > Apps > SehatSlot on your device.",color=MaterialTheme.colorScheme.error)
                }
            }
            OutlinedCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp)) {
                    Text("SehatSlot",style=MaterialTheme.typography.titleMedium)
                    Text("${BuildConfig.VERSION_NAME} (build ${BuildConfig.VERSION_CODE})")
                    UpdateAction(fullLabel=true)
                }
            }
        }
    }
}
