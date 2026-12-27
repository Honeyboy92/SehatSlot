package com.sehatslot.app.ui.reception

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.sehatslot.app.data.reception.BoardDoctorDto
import com.sehatslot.app.data.reception.QueueEntryDto

/** Milestone 6: the live desk board (reception.ts's GET /board) - every doctor's queue at the
 * assigned hospital today, with skip/recall for a waiting or skipped patient. All counts, "now
 * serving" and wait estimates are the server's own simulation output (queue.ts), never recomputed
 * here. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReceptionBoardScreen(viewModel: ReceptionBoardViewModel) {
    val state by viewModel.state.collectAsState()
    var skipTarget by remember { mutableStateOf<Int?>(null) }
    var skipReason by remember { mutableStateOf("") }

    LaunchedEffect(Unit) { viewModel.loadHospitalsThenBoard() }

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        state.error?.let { Text(it, Modifier.padding(top = 8.dp)) }
        state.message?.let { Text(it, Modifier.padding(top = 8.dp)) }
        Row(Modifier.fillMaxWidth(),verticalAlignment=androidx.compose.ui.Alignment.CenterVertically) {
            Text(state.hospitals.firstOrNull { it.id == state.selectedHospitalId }?.name ?: "Live queue",
                modifier=Modifier.weight(1f),style=MaterialTheme.typography.titleMedium)
            TextButton(onClick={ viewModel.loadHospitalsThenBoard() },enabled=!state.loading && state.busyAppointmentId==null) {
                Text("Refresh")
            }
        }
        state.board?.let { b ->
            listOf("Waiting" to b.stats.waiting, "In room" to b.stats.inConsultation,
                "Done" to b.stats.completed, "Walk-ins" to b.stats.walkIns).chunked(2).forEach { pair ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                    pair.forEach { (label,count) ->
                        Text("$label   $count",Modifier.weight(1f).padding(vertical=4.dp),
                            style=MaterialTheme.typography.labelLarge,color=MaterialTheme.colorScheme.primary)
                    }
                }
            }
        }
        if (state.loading) {
            CircularProgressIndicator(Modifier.padding(16.dp))
        } else {
            LazyColumn(Modifier.fillMaxSize().padding(top = 8.dp)) {
                if (state.board?.doctors.isNullOrEmpty() && state.error == null) {
                    item { Text("No doctors in today's queue.", Modifier.padding(vertical = 12.dp)) }
                }
                items(state.board?.doctors ?: emptyList(), key = { it.id }) { doc ->
                    DoctorQueueCard(
                        doctor = doc,
                        busyId = state.busyAppointmentId,
                        onSkip = { skipTarget = it; skipReason = "" },
                        onRecall = { viewModel.recall(it) },
                    )
                }
            }
        }
    }

    skipTarget?.let { id ->
        AlertDialog(
            onDismissRequest = { skipTarget = null },
            title = { Text("Mark as skipped") },
            text = {
                OutlinedTextField(
                    value = skipReason,
                    onValueChange = { skipReason = it },
                    label = { Text("Reason (required)") },
                )
            },
            confirmButton = {
                TextButton(
                    onClick = { if (skipReason.trim().length >= 3) { viewModel.skip(id, skipReason); skipTarget = null } },
                ) { Text("Confirm") }
            },
            dismissButton = { TextButton(onClick = { skipTarget = null }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun DoctorQueueCard(
    doctor: BoardDoctorDto,
    busyId: Int?,
    onSkip: (Int) -> Unit,
    onRecall: (Int) -> Unit,
) {
    Card(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        Column(Modifier.padding(12.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("${doctor.name} (${doctor.specialization ?: ""})", Modifier.weight(1f))
                Text(doctor.state)
            }
            doctor.summary?.nowServing?.tokenNumber?.let { Text("Now serving: $it") }
            if (!doctor.worksToday) {
                Text("Not scheduled today")
            } else if (doctor.entries.isEmpty()) {
                Text("No patients yet")
            } else {
                Divider(Modifier.padding(vertical = 6.dp))
                doctor.entries.forEach { e -> QueueEntryRow(e, busy = busyId == e.id, onSkip = onSkip, onRecall = onRecall) }
            }
        }
    }
}

@Composable
private fun QueueEntryRow(
    e: QueueEntryDto,
    busy: Boolean,
    onSkip: (Int) -> Unit,
    onRecall: (Int) -> Unit,
) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        Column(Modifier.weight(1f)) {
            Text("${e.time} ${e.patientName}${if (e.source == "walk_in") " (walk-in)" else ""}")
            Text("Token ${e.tokenNumber ?: "-"} • ${e.queueStatus}${e.waitMinutes?.let { " • ~$it min" } ?: ""}")
        }
        when (e.queueStatus) {
            "waiting" -> TextButton(onClick = { onSkip(e.id) }, enabled = !busy) { Text("Skip") }
            "skipped" -> TextButton(onClick = { onRecall(e.id) }, enabled = !busy) { Text("Recall") }
            else -> Unit
        }
    }
}
