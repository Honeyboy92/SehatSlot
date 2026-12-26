package com.sehatslot.app.ui.doctor

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.sehatslot.app.data.doctor.DayAppointmentDto

/** Milestone 5: doctor's live day view (doctor.ts's GET /day). Delay/cancel actions call the
 * server's own doctor-initiated endpoints directly - no client-side status math. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorDayScreen(
    viewModel: DoctorDayViewModel,
    onOpenDetail: (Int) -> Unit,
) {
    val state by viewModel.state.collectAsState()
    var delayTarget by remember { mutableStateOf<Int?>(null) }
    var delayMinutes by remember { mutableIntStateOf(15) }
    var cancelTarget by remember { mutableStateOf<Int?>(null) }
    var cancelReason by remember { mutableStateOf("") }

    LaunchedEffect(Unit) { viewModel.load(null) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Today — ${state.date ?: ""}") },
                actions = {
                    IconButton(onClick = { viewModel.load(state.date) }) {
                        Icon(Icons.Filled.Refresh, contentDescription = "Refresh")
                    }
                },
            )
        },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            Row(
                Modifier.fillMaxWidth().padding(12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                val s = state.stats
                AssistChip(onClick = {}, label = { Text("Total ${s.total}") })
                AssistChip(onClick = {}, label = { Text("Waiting ${s.waiting}") })
                AssistChip(onClick = {}, label = { Text("Done ${s.completed}") })
                AssistChip(onClick = {}, label = { Text("Delayed ${s.delayed}") })
            }
            if (state.loading) {
                Row(Modifier.fillMaxWidth().padding(24.dp), horizontalArrangement = Arrangement.Center) {
                    CircularProgressIndicator()
                }
            } else if (state.error != null) {
                Text(state.error ?: "", Modifier.padding(16.dp))
            } else if (state.appointments.isEmpty()) {
                Text("No appointments today.", Modifier.padding(16.dp))
            } else {
                LazyColumn(Modifier.fillMaxSize()) {
                    items(state.appointments, key = { it.id }) { appt ->
                        DayAppointmentCard(
                            appt = appt,
                            busy = state.busyId == appt.id,
                            onOpenDetail = { onOpenDetail(appt.id) },
                            onDelay = { delayTarget = appt.id; delayMinutes = 15 },
                            onCancel = { cancelTarget = appt.id; cancelReason = "" },
                        )
                    }
                }
            }
            state.message?.let { Text(it, Modifier.padding(16.dp)) }
        }
    }

    delayTarget?.let { id ->
        AlertDialog(
            onDismissRequest = { delayTarget = null },
            title = { Text("Delay appointment") },
            text = {
                Column {
                    Text("Push this patient back (minutes):")
                    OutlinedTextField(
                        value = delayMinutes.toString(),
                        onValueChange = { delayMinutes = it.toIntOrNull() ?: delayMinutes },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { viewModel.delay(id, delayMinutes, ""); delayTarget = null }) { Text("Delay") }
            },
            dismissButton = { TextButton(onClick = { delayTarget = null }) { Text("Cancel") } },
        )
    }

    cancelTarget?.let { id ->
        AlertDialog(
            onDismissRequest = { cancelTarget = null },
            title = { Text("Cancel appointment") },
            text = {
                OutlinedTextField(
                    value = cancelReason,
                    onValueChange = { cancelReason = it },
                    label = { Text("Reason") },
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                TextButton(onClick = { viewModel.cancel(id, cancelReason); cancelTarget = null }) { Text("Confirm cancel") }
            },
            dismissButton = { TextButton(onClick = { cancelTarget = null }) { Text("Back") } },
        )
    }
}

@Composable
private fun DayAppointmentCard(
    appt: DayAppointmentDto,
    busy: Boolean,
    onOpenDetail: () -> Unit,
    onDelay: () -> Unit,
    onCancel: () -> Unit,
) {
    Card(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp)) {
        Column(Modifier.padding(12.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("${appt.time} • ${appt.patientName}")
                Text(appt.queueStatus ?: appt.status)
            }
            Text("Token ${appt.tokenNumber ?: "-"} • ${appt.hospitalName}")
            if (appt.source == "walk_in") Text("Walk-in")
            appt.delayedUntil?.let { Text("Delayed to $it${appt.delayReason?.let { r -> " ($r)" } ?: ""}") }
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(onClick = onOpenDetail) { Text("Details") }
                if (appt.status == "confirmed" && (appt.queueStatus == "waiting" || appt.queueStatus == "skipped")) {
                    TextButton(onClick = onDelay, enabled = !busy) { Text("Delay") }
                    TextButton(onClick = onCancel, enabled = !busy) { Text("Cancel") }
                }
                if (busy) {
                    Spacer(Modifier.height(1.dp))
                    CircularProgressIndicator(modifier = Modifier.height(16.dp), strokeWidth = 2.dp)
                }
            }
        }
    }
}
