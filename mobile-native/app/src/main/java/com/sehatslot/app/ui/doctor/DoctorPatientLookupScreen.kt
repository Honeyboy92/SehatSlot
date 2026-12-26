package com.sehatslot.app.ui.doctor

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.sehatslot.app.data.doctor.RxItemDto

/** Milestone 5: patient lookup + electronic prescription. Every submission is a new, independent,
 * permanent record (see DoctorPatientViewModel's KDoc for the backend amendment-history gap). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorPatientLookupScreen(viewModel: DoctorPatientViewModel) {
    val state by viewModel.state.collectAsState()
    var code by remember { mutableStateOf("") }
    var notes by remember { mutableStateOf("") }
    var rxItems by remember { mutableStateOf(listOf<RxItemDto>()) }
    var medicine by remember { mutableStateOf("") }
    var dosage by remember { mutableStateOf("") }
    var duration by remember { mutableStateOf("") }
    var instructions by remember { mutableStateOf("") }

    Scaffold(topBar = { TopAppBar(title = { Text("Patients") }) }) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(16.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = code,
                    onValueChange = { code = it },
                    label = { Text("Patient ID") },
                    modifier = Modifier.weight(1f),
                )
                Button(onClick = { viewModel.search(code) }, enabled = !state.searching) { Text("Search") }
            }
            state.searchError?.let { Text(it, Modifier.padding(top = 8.dp)) }
            if (state.searching) CircularProgressIndicator(Modifier.padding(16.dp))

            state.result?.let { r ->
                Divider(Modifier.padding(vertical = 12.dp))
                Text(r.patient.fullName + " (" + r.patient.patientCode + ")" + (r.patient.age?.let { ", $it yrs" } ?: ""))

                Row(Modifier.padding(top = 8.dp)) {
                    if (!state.writingRx) {
                        Button(onClick = { rxItems = emptyList(); notes = ""; viewModel.openRxForm() }) { Text("New prescription") }
                    }
                }

                if (state.writingRx) {
                    Column(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                        Text("New prescription")
                        OutlinedTextField(value = notes, onValueChange = { notes = it }, label = { Text("Notes / diagnosis") }, modifier = Modifier.fillMaxWidth())
                        Text("Medicines", Modifier.padding(top = 8.dp))
                        rxItems.forEachIndexed { idx, item ->
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("${item.medicine} — ${item.dosage}, ${item.duration}")
                                IconButton(onClick = { rxItems = rxItems.toMutableList().also { it.removeAt(idx) } }) {
                                    androidx.compose.material3.Icon(Icons.Filled.Delete, contentDescription = "Remove")
                                }
                            }
                        }
                        OutlinedTextField(value = medicine, onValueChange = { medicine = it }, label = { Text("Medicine") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = dosage, onValueChange = { dosage = it }, label = { Text("Dosage") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = duration, onValueChange = { duration = it }, label = { Text("Duration") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = instructions, onValueChange = { instructions = it }, label = { Text("Instructions (optional)") }, modifier = Modifier.fillMaxWidth())
                        Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = {
                                if (medicine.isNotBlank() && dosage.isNotBlank() && duration.isNotBlank()) {
                                    rxItems = rxItems + RxItemDto(medicine, dosage, instructions.ifBlank { null }, duration)
                                    medicine = ""; dosage = ""; duration = ""; instructions = ""
                                }
                            }) { Text("Add medicine") }
                        }
                        state.rxError?.let { Text(it) }
                        Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = { viewModel.submitPrescription(r.patient.patientCode, null, notes, rxItems) },
                                enabled = !state.rxSubmitting,
                            ) { Text("Submit prescription") }
                            TextButton(onClick = { viewModel.closeRxForm() }) { Text("Cancel") }
                        }
                    }
                }
                state.rxSuccessId?.let { Text("Prescription saved (#$it).", Modifier.padding(top = 8.dp)) }

                Divider(Modifier.padding(vertical = 12.dp))
                Text("Visit history")
                LazyColumn(Modifier.fillMaxWidth()) {
                    items(r.visits) { v -> Text("${v.date} — ${v.status}") }
                }
                Divider(Modifier.padding(vertical = 12.dp))
                Text("Past prescriptions")
                LazyColumn(Modifier.fillMaxWidth()) {
                    items(r.prescriptions) { p ->
                        Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                            Column(Modifier.padding(8.dp)) {
                                Text(p.createdAt)
                                p.notes?.let { Text(it) }
                                p.items.forEach { it2 -> Text("${it2.medicine} — ${it2.dosage}, ${it2.duration}") }
                            }
                        }
                    }
                }
            }
        }
    }
}
