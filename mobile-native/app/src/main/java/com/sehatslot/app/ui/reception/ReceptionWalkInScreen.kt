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
import androidx.compose.material3.Button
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
import com.sehatslot.app.data.reception.WalkInDoctorDto

/** Milestone 6: walk-in registration (reception.ts's GET /doctors free-slot listing, POST
 * /walk-ins). A walk-in is booked into a real free slot the server found - never a slot this
 * screen invents - and prints the same kind of ticket/QR an online booking gets. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReceptionWalkInScreen(viewModel: ReceptionWalkInViewModel) {
    val state by viewModel.state.collectAsState()
    var selectedDoctor by remember { mutableStateOf<WalkInDoctorDto?>(null) }
    var selectedTime by remember { mutableStateOf<String?>(null) }
    var fullName by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var age by remember { mutableStateOf("") }
    var cash by remember { mutableStateOf("") }

    LaunchedEffect(Unit) { viewModel.loadHospitalsThenDoctors() }

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        if (state.hospitals.size > 1) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                state.hospitals.forEach { h ->
                    FilterChip(selected = state.selectedHospitalId == h.id, onClick = { viewModel.selectHospital(h.id) }, label = { Text(h.name) })
                }
            }
        }
        state.error?.let { Text(it, Modifier.padding(top = 8.dp)) }

        if (state.loading) {
            CircularProgressIndicator(Modifier.padding(16.dp))
        } else if (selectedDoctor == null) {
            Text("Doctors available today", Modifier.padding(top = 8.dp))
            LazyColumn(Modifier.fillMaxSize().padding(top = 8.dp)) {
                items(state.doctors, key = { it.id }) { d ->
                    Card(
                        onClick = { if (d.freeSlots.isNotEmpty()) { selectedDoctor = d; selectedTime = d.nextFree } },
                        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                    ) {
                        Column(Modifier.padding(12.dp)) {
                            Text("${d.name} (${d.specialization ?: ""})")
                            Text(if (d.freeSlots.isEmpty()) "No free slots left today" else "Next free: ${d.nextFree} • Fee PKR ${d.fee ?: "-"}")
                        }
                    }
                }
            }
        } else {
            val d = selectedDoctor!!
            Column(Modifier.fillMaxWidth().padding(top = 8.dp)) {
                Text("Walk-in for ${d.name}")
                Text("Pick a free slot:")
                LazyRow(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
                    items(d.freeSlots) { slot ->
                        FilterChip(
                            selected = selectedTime == slot.time,
                            onClick = { selectedTime = slot.time },
                            label = { Text(slot.time) },
                            modifier = Modifier.padding(end = 6.dp),
                        )
                    }
                }
                OutlinedTextField(value = fullName, onValueChange = { fullName = it }, label = { Text("Patient full name") }, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = phone, onValueChange = { phone = it }, label = { Text("Phone") }, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = age, onValueChange = { age = it }, label = { Text("Age (optional)") }, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = cash, onValueChange = { cash = it }, label = { Text("Cash collected (optional)") }, modifier = Modifier.weight(1f))
                }
                Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            viewModel.registerWalkIn(
                                d.id, selectedTime, fullName, phone,
                                age.toIntOrNull(), null, cash.toIntOrNull(),
                            )
                        },
                        enabled = !state.submitting && fullName.isNotBlank() && phone.isNotBlank() && selectedTime != null,
                    ) { Text("Register walk-in") }
                    TextButton(onClick = { selectedDoctor = null; selectedTime = null; fullName = ""; phone = ""; age = ""; cash = "" }) { Text("Back") }
                }
            }
        }
    }

    state.ticket?.let { ticket ->
        AlertDialog(
            onDismissRequest = { viewModel.dismissTicket(); selectedDoctor = null; fullName = ""; phone = ""; age = ""; cash = "" },
            title = { Text("Walk-in registered") },
            text = {
                Column {
                    Text("Token: ${ticket.tokenNumber ?: "-"}")
                    Text("Patient: ${ticket.patientName ?: "-"}")
                    Text("Doctor: ${ticket.doctorName ?: "-"}")
                    Text("Time: ${ticket.time ?: "-"}")
                }
            },
            confirmButton = {
                TextButton(onClick = { viewModel.dismissTicket(); selectedDoctor = null; fullName = ""; phone = ""; age = ""; cash = "" }) { Text("Done") }
            },
        )
    }
}
