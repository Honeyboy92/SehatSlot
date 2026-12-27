package com.sehatslot.app.ui.reception

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/** Milestone 6: QR scan or manual token entry -> preview -> confirm check-in. Scan/manual share
 * the exact same lookup+confirm path (reception.ts's GET /lookup, POST /check-in) - a QR code is
 * just a faster way to type the same verification code. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReceptionCheckInScreen(viewModel: ReceptionCheckInViewModel, scan: Boolean = true) {
    val state by viewModel.state.collectAsState()
    var useScanner by remember(scan) { mutableStateOf(scan) }
    var manualCode by remember { mutableStateOf("") }

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = useScanner, onClick = { useScanner = true }, label = { Text("Scan QR") })
            FilterChip(selected = !useScanner, onClick = { useScanner = false }, label = { Text("Manual code") })
        }

        if (state.result == null) {
            if (useScanner) {
                Box(Modifier.fillMaxWidth().aspectRatio(0.8f).padding(top = 12.dp)) {
                    QrScannerView(modifier = Modifier.fillMaxSize()) { raw -> viewModel.lookup(raw) }
                }
            } else {
                Row(Modifier.fillMaxWidth().padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = manualCode,
                        onValueChange = { manualCode = it },
                        label = { Text("Booking / verification code") },
                        modifier = Modifier.weight(1f),
                    )
                    Button(onClick = { viewModel.lookup(manualCode) }, enabled = !state.looking) { Text("Look up") }
                }
            }
        }

        if (state.looking) CircularProgressIndicator(Modifier.padding(top = 16.dp))
        state.error?.let { Text(it, Modifier.padding(top = 12.dp)) }

        state.result?.let { t ->
            Card(Modifier.fillMaxWidth().padding(top = 16.dp)) {
                Column(Modifier.padding(16.dp)) {
                    Text("${t.patientName} (${t.patientCode})")
                    Text("${t.doctorName} • ${t.hospitalName}")
                    Text("${t.date} ${t.time}")
                    Text("Token: ${t.tokenNumber ?: "-"} • Status: ${t.appointmentStatus}")
                    if (!t.isToday) Text("Warning: this booking is not for today.")
                    t.queueStatus?.let { qs -> Text("Queue status: $qs") }
                    Divider(Modifier.padding(vertical = 12.dp))
                    if (state.checkedInAppointmentId != null) {
                        Text(state.checkInMessage ?: "Checked in.")
                        OutlinedButton(onClick = { viewModel.reset(); manualCode = "" }) { Text("Scan next patient") }
                    } else {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { viewModel.confirmCheckIn(if (useScanner) "qr" else "code") }, enabled = !state.checkingIn) {
                                Text("Confirm check-in")
                            }
                            OutlinedButton(onClick = { viewModel.reset(); manualCode = "" }) { Text("Cancel") }
                        }
                    }
                }
            }
        }
    }
}
