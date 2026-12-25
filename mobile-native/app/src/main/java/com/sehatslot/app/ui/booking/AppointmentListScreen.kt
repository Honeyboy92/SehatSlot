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
import com.sehatslot.app.data.booking.AppointmentDto
import com.sehatslot.app.data.booking.BookingRepository

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppointmentListScreen(repository: BookingRepository, onBack: () -> Unit, onOpenAppointment: (Int) -> Unit) {
    val vm: AppointmentListViewModel = viewModel(factory = AppointmentListViewModelFactory(repository))
    val state by vm.state.collectAsState()

    LaunchedEffect(Unit) { vm.load() }

    Scaffold(topBar = { TopAppBar(title = { Text("My Appointments") }, navigationIcon = { TextButton(onClick = onBack) { Text("Back") } }) }) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when {
                state.loading -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                state.error != null -> Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(state.error ?: "", color = MaterialTheme.colorScheme.error)
                    Spacer(Modifier.height(8.dp))
                    Button(onClick = { vm.load() }) { Text("Retry") }
                }
                state.appointments.isEmpty() -> Text("No appointments yet.", Modifier.align(Alignment.Center))
                else -> LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    items(state.appointments) { a -> AppointmentRow(a, onClick = { onOpenAppointment(a.id) }) }
                }
            }
        }
    }
}

@Composable
private fun AppointmentRow(a: AppointmentDto, onClick: () -> Unit) {
    ElevatedCard(onClick = onClick, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(a.doctorName, fontWeight = FontWeight.SemiBold)
                StatusBadge(a.status)
            }
            Text(a.specialization + " - " + a.hospitalName, style = MaterialTheme.typography.bodySmall)
            Text("${a.date} ${a.time}", style = MaterialTheme.typography.bodySmall)
            a.bookingCode?.let { Text("Booking: $it", style = MaterialTheme.typography.bodySmall) }
        }
    }
}

@Composable
private fun StatusBadge(status: String) {
    val color = when (status) {
        "confirmed" -> MaterialTheme.colorScheme.primary
        "awaiting_payment", "pending_verification" -> MaterialTheme.colorScheme.tertiary
        "cancelled" -> MaterialTheme.colorScheme.error
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }
    Text(status.replace('_', ' '), color = color, style = MaterialTheme.typography.labelMedium)
}
