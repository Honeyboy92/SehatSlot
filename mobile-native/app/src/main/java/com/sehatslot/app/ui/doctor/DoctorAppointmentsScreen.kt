package com.sehatslot.app.ui.doctor

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/** Milestone 5: upcoming/history appointment lists (doctor.ts's GET /appointments?scope=). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorAppointmentsScreen(
    viewModel: DoctorAppointmentsViewModel,
    onOpenDetail: (Int) -> Unit,
) {
    val state by viewModel.state.collectAsState()
    LaunchedEffect(Unit) { viewModel.load() }

    Scaffold(topBar = { TopAppBar(title = { Text("Appointments") }) }) { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = state.scope == "upcoming", onClick = { viewModel.setScope("upcoming") }, label = { Text("Upcoming") })
                FilterChip(selected = state.scope == "history", onClick = { viewModel.setScope("history") }, label = { Text("History") })
            }
            if (state.loading) {
                CircularProgressIndicator(Modifier.padding(16.dp))
            } else if (state.error != null) {
                Text(state.error ?: "", Modifier.padding(16.dp))
            } else if (state.appointments.isEmpty()) {
                Text("No appointments here.", Modifier.padding(16.dp))
            } else {
                LazyColumn(Modifier.fillMaxSize()) {
                    items(state.appointments, key = { it.id }) { appt ->
                        Card(
                            onClick = { onOpenDetail(appt.id) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                        ) {
                            Column(Modifier.padding(12.dp).fillMaxWidth()) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text("${appt.date} ${appt.time}")
                                    Text(appt.status)
                                }
                                Text("${appt.patientName} (${appt.patientCode}) • ${appt.hospitalName}")
                                Text("Token ${appt.tokenNumber ?: "-"}")
                            }
                        }
                    }
                }
            }
        }
    }
}
