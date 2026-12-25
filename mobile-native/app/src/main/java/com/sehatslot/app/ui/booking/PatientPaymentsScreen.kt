package com.sehatslot.app.ui.booking

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.sehatslot.app.data.booking.BookingRepository
import com.sehatslot.app.data.booking.PatientPaymentDto

/** Milestone 4: patient-side payment tracking - GET /patient/payments, reused as-is. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PatientPaymentsScreen(repository: BookingRepository, onBack: () -> Unit) {
    val vm: PatientPaymentsViewModel = viewModel(factory = PatientPaymentsViewModelFactory(repository))
    val state by vm.state.collectAsState()

    LaunchedEffect(Unit) { vm.load() }

    Scaffold(topBar = { TopAppBar(title = { Text("My Payments") }, navigationIcon = { TextButton(onClick = onBack) { Text("Back") } }) }) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when {
                state.loading -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                state.error != null -> Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(state.error ?: "", color = MaterialTheme.colorScheme.error)
                    Spacer(Modifier.height(8.dp))
                    Button(onClick = { vm.load() }) { Text("Retry") }
                }
                state.payments.isEmpty() -> Text("No payments yet.", Modifier.align(Alignment.Center))
                else -> LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    items(state.payments) { p -> PaymentHistoryCard(p) }
                }
            }
        }
    }
}

@Composable
private fun PaymentHistoryCard(p: PatientPaymentDto) {
    ElevatedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("PKR ${p.amount}", fontWeight = FontWeight.SemiBold)
                Text(p.status.replaceFirstChar { it.uppercase() })
            }
            Text("Dr. ${p.doctorName} - ${p.date}", style = MaterialTheme.typography.bodySmall)
            Text("Reference: ${p.reference}", style = MaterialTheme.typography.bodySmall)
            p.receiptNo?.let { Text("Receipt: $it", style = MaterialTheme.typography.bodySmall) }
            p.reviewNote?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
        }
    }
}
