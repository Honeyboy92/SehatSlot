package com.sehatslot.app.ui.booking

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.sehatslot.app.data.booking.BookingRepository
import com.sehatslot.app.data.discovery.DiscoveryRepository

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BookingConfirmScreen(
    discoveryRepository: DiscoveryRepository,
    bookingRepository: BookingRepository,
    doctorId: Int,
    hospitalId: Int,
    date: String,
    time: String,
    onBack: () -> Unit,
    onReserved: (appointmentId: Int, amountDue: Int, requiresPayment: Boolean, holdMinutes: Int) -> Unit,
) {
    val vm: BookingConfirmViewModel = viewModel(
        factory = BookingConfirmViewModelFactory(discoveryRepository, bookingRepository, doctorId, hospitalId, date, time),
    )
    val state by vm.state.collectAsState()

    LaunchedEffect(Unit) { vm.load() }
    LaunchedEffect(state.reserved) {
        state.reserved?.let { r -> onReserved(r.appointmentId, r.amountDue, r.requiresPayment, r.holdMinutes) }
    }

    Scaffold(topBar = { TopAppBar(title = { Text("Confirm Booking") }, navigationIcon = { TextButton(onClick = onBack) { Text("Back") } }) }) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when {
                state.loading -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                state.doctor == null -> Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(state.error ?: "Couldn't load this doctor.", color = MaterialTheme.colorScheme.error)
                    Spacer(Modifier.height(8.dp))
                    Button(onClick = { vm.load() }) { Text("Retry") }
                }
                else -> {
                    val d = state.doctor!!
                    val hospital = d.hospitals.firstOrNull { it.id == hospitalId }
                    Column(Modifier.align(Alignment.TopCenter).widthIn(max=640.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
                        Text("Review your appointment", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(20.dp))
                        ElevatedCard(Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(20.dp)) {
                                SummaryRow("Doctor", d.fullName)
                                SummaryRow("Specialization", d.specialization)
                                SummaryRow("Hospital", hospital?.name ?: "-")
                                SummaryRow("Date", date)
                                SummaryRow("Time", time)
                                Divider(Modifier.padding(vertical = 12.dp))
                                val total = state.fee ?: d.consultationFee
                                hospital?.tokenBase?.let { base ->
                                    SummaryRow("Doctor token", "PKR $base")
                                    SummaryRow("Platform fee (30%)", "PKR ${total-base}")
                                }
                                SummaryRow("Before discounts", "PKR $total", emphasize = true)
                            }
                        }
                        Spacer(Modifier.height(12.dp))
                        Text(
                            "Tapping Confirm reserves this slot for a few minutes while you complete payment. " +
                                "It is not a final booking until your payment is verified.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        state.error?.let {
                            Spacer(Modifier.height(12.dp))
                            Text(it, color = MaterialTheme.colorScheme.error)
                        }
                        Spacer(Modifier.height(20.dp))
                        Button(onClick = { vm.confirmAndReserve() }, enabled = !state.reserving, modifier = Modifier.fillMaxWidth()) {
                            if (state.reserving) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp) else Text("Confirm & Reserve Slot")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SummaryRow(label: String, value: String, emphasize: Boolean = false) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, modifier=Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, modifier=Modifier.weight(1.25f), textAlign=TextAlign.End, fontWeight = if (emphasize) FontWeight.Bold else FontWeight.Normal)
    }
}
