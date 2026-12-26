package com.sehatslot.app.ui.doctor

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorAppointmentDetailScreen(
    viewModel: DoctorAppointmentDetailViewModel,
    onBack: () -> Unit,
) {
    val state by viewModel.state.collectAsState()
    var showDelay by remember { mutableStateOf(false) }
    var delayMinutes by remember { mutableIntStateOf(15) }
    var showCancel by remember { mutableStateOf(false) }
    var cancelReason by remember { mutableStateOf("") }

    LaunchedEffect(Unit) { viewModel.load() }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Appointment") },
                navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.Filled.ArrowBack, contentDescription = "Back") } },
            )
        },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(16.dp)) {
            if (state.loading) {
                CircularProgressIndicator()
            } else if (state.error != null) {
                Text(state.error ?: "")
            } else {
                val d = state.detail
                if (d != null) {
                    val a = d.appointment
                    Text("${a.date} ${a.time} • ${a.status}")
                    Text("${a.patientName} (${a.patientCode})${a.age?.let { ", $it yrs" } ?: ""}${a.gender?.let { ", $it" } ?: ""}")
                    a.phone?.let { Text(it) }
                    Text(a.hospitalName)
                    Text("Token: ${a.tokenNumber ?: "-"}")
                    a.fee?.let { Text("Fee: PKR $it") }
                    a.cancelReason?.let { Text("Cancel reason: $it") }

                    Row(Modifier.fillMaxWidth().padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { viewModel.accept() }, enabled = !state.busy) { Text("Accept") }
                        OutlinedButton(onClick = { showDelay = true }, enabled = !state.busy) { Text("Delay") }
                        OutlinedButton(onClick = { showCancel = true }, enabled = !state.busy) { Text("Cancel") }
                    }
                    state.message?.let { Text(it, Modifier.padding(top = 8.dp)) }

                    Divider(Modifier.padding(vertical = 16.dp))
                    Text("Previous visits")
                    LazyColumn(Modifier.fillMaxWidth()) {
                        items(d.previous) { v -> Text("${v.date} ${v.time} — ${v.status}") }
                    }
                    Divider(Modifier.padding(vertical = 16.dp))
                    Text("Past prescriptions")
                    LazyColumn(Modifier.fillMaxWidth()) {
                        items(d.prescriptions) { p -> Text("${p.at}${p.diagnosis?.let { " — $it" } ?: ""}") }
                    }
                    Divider(Modifier.padding(vertical = 16.dp))
                    Text("Timeline")
                    LazyColumn(Modifier.fillMaxWidth()) {
                        items(d.events) { ev -> Text("${ev.at}: ${ev.event}${ev.detail?.let { " ($it)" } ?: ""}") }
                    }
                }
            }
        }
    }

    if (showDelay) {
        AlertDialog(
            onDismissRequest = { showDelay = false },
            title = { Text("Delay appointment") },
            text = {
                OutlinedTextField(
                    value = delayMinutes.toString(),
                    onValueChange = { delayMinutes = it.toIntOrNull() ?: delayMinutes },
                    label = { Text("Minutes") },
                )
            },
            confirmButton = { TextButton(onClick = { viewModel.delay(delayMinutes, ""); showDelay = false }) { Text("Delay") } },
            dismissButton = { TextButton(onClick = { showDelay = false }) { Text("Back") } },
        )
    }

    if (showCancel) {
        AlertDialog(
            onDismissRequest = { showCancel = false },
            title = { Text("Cancel appointment") },
            text = {
                OutlinedTextField(
                    value = cancelReason,
                    onValueChange = { cancelReason = it },
                    label = { Text("Reason") },
                )
            },
            confirmButton = { TextButton(onClick = { viewModel.cancel(cancelReason); showCancel = false }) { Text("Confirm") } },
            dismissButton = { TextButton(onClick = { showCancel = false }) { Text("Back") } },
        )
    }
}
