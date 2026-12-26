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
import androidx.compose.material3.AssistChip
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
        if (state.hospitals.size > 1) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                state.hospitals.forEach { h ->
                    FilterChip(selected = state.selectedHospitalId == h.id, onClick = { viewModel.selectHospital(h.id) }, label = { Text(h.name) })
                }
            }
        }
        state.error?.let { Text(it, Modifier.padding(top = 8.dp)) }
        state.message?.let { Text(it, Modifier.padding(top = 8.dp)) }
        state.board?.let { b ->
            Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AssistChip(onClick = {}, label = { Text("Waiting ${b.stats.waiting}") })
                AssistChip(onClick = {}, label = { Text("In room ${b.stats.inConsultation}") })
                AssistChip(onClick = {}, label = { Text("Done ${b.stats.completed}") })
                AssistChip(onClick = {}, label = { Text("Walk-ins ${b.stats.walkIns}") })
            }
        }
        if (state.loading) {
            CircularProgressIndicator(Modifier.padding(16.dp))
        } else {
            LazyColumn(Modifier.fillMaxSize().padding(top = 8.dp)) {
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
                Text("${doctor.name} (${doctor.specialization ?: ""})")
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
        Column {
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
