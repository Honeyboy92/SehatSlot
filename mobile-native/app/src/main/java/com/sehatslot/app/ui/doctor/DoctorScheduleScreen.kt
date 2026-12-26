package com.sehatslot.app.ui.doctor

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import com.sehatslot.app.data.doctor.CreateExceptionRequest
import com.sehatslot.app.data.doctor.CreateScheduleRequest
import com.sehatslot.app.data.doctor.DoctorHospitalDto

private val DAYS = listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")

/** Milestone 5: availability management (doctor.ts's /hospitals, /schedules, /exceptions). The
 * server enforces clash detection and locked-field rules once a schedule has upcoming bookings -
 * a 409 from createSchedule/deleteSchedule surfaces here as-is via the error field. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorScheduleScreen(viewModel: DoctorScheduleViewModel) {
    val state by viewModel.state.collectAsState()
    var showAddSchedule by remember { mutableStateOf(false) }
    var showAddException by remember { mutableStateOf(false) }
    var hospitalMenuOpen by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) { viewModel.load() }

    Scaffold(
        topBar = { TopAppBar(title = { Text("Schedule") }) },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(16.dp)) {
            if (state.loading) {
                CircularProgressIndicator()
            } else {
                state.error?.let { Text(it) }
                state.message?.let { Text(it) }

                Text("My hospitals")
                state.myHospitals.forEach { h -> Text("${h.name}${h.effectiveFee?.let { " — PKR $it" } ?: ""}") }
                Row(Modifier.padding(top = 4.dp)) {
                    Box {
                        OutlinedButton(onClick = { hospitalMenuOpen = true }) { Text("Link another hospital") }
                        DropdownMenu(expanded = hospitalMenuOpen, onDismissRequest = { hospitalMenuOpen = false }) {
                            val linkedIds = state.myHospitals.map { it.id }.toSet()
                            state.allHospitals.filter { it.id !in linkedIds }.forEach { h ->
                                DropdownMenuItem(text = { Text(h.name) }, onClick = { hospitalMenuOpen = false; viewModel.linkHospital(h.id) })
                            }
                        }
                    }
                }

                Divider(Modifier.padding(vertical = 16.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("Weekly schedules")
                    TextButton(onClick = { showAddSchedule = true }, enabled = state.myHospitals.isNotEmpty()) { Text("+ Add") }
                }
                LazyColumn(Modifier.fillMaxWidth()) {
                    items(state.schedules, key = { it.id }) { s ->
                        Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                            Row(Modifier.fillMaxWidth().padding(8.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                Column {
                                    Text("${DAYS.getOrElse(s.dayOfWeek) { s.dayOfWeek.toString() }} ${s.startTime}-${s.endTime}")
                                    Text("${s.hospitalName} • ${s.slotMinutes}min • max ${s.maxTokens}")
                                }
                                IconButton(onClick = { viewModel.deleteSchedule(s.id) }) {
                                    Icon(Icons.Filled.Delete, contentDescription = "Remove schedule")
                                }
                            }
                        }
                    }
                }

                Divider(Modifier.padding(vertical = 16.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("Time off / blocked slots")
                    TextButton(onClick = { showAddException = true }, enabled = state.myHospitals.isNotEmpty()) { Text("+ Add") }
                }
                LazyColumn(Modifier.fillMaxWidth()) {
                    items(state.exceptions, key = { it.id }) { e ->
                        Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                            Row(Modifier.fillMaxWidth().padding(8.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                Column {
                                    Text("${e.date}${e.startTime?.let { " ${it}-${e.endTime}" } ?: " (full day)"}")
                                    e.reason?.let { Text(it) }
                                }
                                IconButton(onClick = { viewModel.deleteException(e.id) }) {
                                    Icon(Icons.Filled.Delete, contentDescription = "Remove")
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAddSchedule) {
        AddScheduleDialog(
            hospitals = state.myHospitals,
            onDismiss = { showAddSchedule = false },
            onCreate = { req -> viewModel.createSchedule(req); showAddSchedule = false },
        )
    }
    if (showAddException) {
        AddExceptionDialog(
            hospitals = state.myHospitals,
            onDismiss = { showAddException = false },
            onCreate = { req -> viewModel.createException(req); showAddException = false },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AddScheduleDialog(
    hospitals: List<DoctorHospitalDto>,
    onDismiss: () -> Unit,
    onCreate: (CreateScheduleRequest) -> Unit,
) {
    var hospitalId by remember { mutableStateOf(hospitals.firstOrNull()?.id ?: 0) }
    var dayOfWeek by remember { mutableIntStateOf(1) }
    var startTime by remember { mutableStateOf("09:00") }
    var endTime by remember { mutableStateOf("13:00") }
    var slotMinutes by remember { mutableIntStateOf(15) }
    var maxTokens by remember { mutableIntStateOf(20) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Add weekly schedule") },
        text = {
            Column {
                Text("Hospital: ${hospitals.firstOrNull { it.id == hospitalId }?.name ?: "-"}")
                Row {
                    DAYS.forEachIndexed { idx, label ->
                        TextButton(onClick = { dayOfWeek = idx }) { Text(if (idx == dayOfWeek) "[$label]" else label) }
                    }
                }
                OutlinedTextField(value = startTime, onValueChange = { startTime = it }, label = { Text("Start (HH:MM)") })
                OutlinedTextField(value = endTime, onValueChange = { endTime = it }, label = { Text("End (HH:MM)") })
                OutlinedTextField(value = slotMinutes.toString(), onValueChange = { slotMinutes = it.toIntOrNull() ?: slotMinutes }, label = { Text("Slot minutes") })
                OutlinedTextField(value = maxTokens.toString(), onValueChange = { maxTokens = it.toIntOrNull() ?: maxTokens }, label = { Text("Max tokens") })
            }
        },
        confirmButton = {
            Button(onClick = { onCreate(CreateScheduleRequest(hospitalId, dayOfWeek, startTime, endTime, slotMinutes, maxTokens)) }) { Text("Add") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AddExceptionDialog(
    hospitals: List<DoctorHospitalDto>,
    onDismiss: () -> Unit,
    onCreate: (CreateExceptionRequest) -> Unit,
) {
    var date by remember { mutableStateOf("") }
    var reason by remember { mutableStateOf("") }
    val hospitalId = hospitals.firstOrNull()?.id

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Block a day / time off") },
        text = {
            Column {
                OutlinedTextField(value = date, onValueChange = { date = it }, label = { Text("Date (YYYY-MM-DD)") })
                OutlinedTextField(value = reason, onValueChange = { reason = it }, label = { Text("Reason") })
            }
        },
        confirmButton = {
            Button(
                onClick = { if (date.isNotBlank()) onCreate(CreateExceptionRequest(date, hospitalId, null, null, reason)) },
            ) { Text("Add") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}
