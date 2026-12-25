package com.sehatslot.app.ui.discovery

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items as rowItems
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.sehatslot.app.data.discovery.DiscoveryRepository
import com.sehatslot.app.data.discovery.DoctorDayDto
import com.sehatslot.app.data.discovery.HospitalRefDto
import com.sehatslot.app.data.discovery.SlotDto
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorDetailScreen(repository: DiscoveryRepository, doctorId: Int, onBack: () -> Unit, onBookSlot: (hospitalId: Int, date: String, time: String) -> Unit) {
    val vm: DoctorDetailViewModel = viewModel(factory = DoctorDetailViewModelFactory(repository, doctorId))
    val state by vm.state.collectAsState()
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    LaunchedEffect(doctorId) { vm.load() }

    Scaffold(
        topBar = { TopAppBar(title = { Text("Doctor Profile") }, navigationIcon = { TextButton(onClick = onBack) { Text("Back") } }) },
        snackbarHost = { SnackbarHost(snackbarHostState) },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when {
                state.loading -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                state.doctor == null -> Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(state.error ?: "Couldn't load this doctor.", color = MaterialTheme.colorScheme.error)
                    Spacer(Modifier.height(8.dp))
                    Button(onClick = { vm.load() }) { Text("Retry") }
                }
                else -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp)) {
                    val d = state.doctor!!
                    Text(d.fullName, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
                    Text(d.specialization, color = MaterialTheme.colorScheme.primary)
                    Text("${d.qualifications} · ${d.experienceYears} yrs experience" + if (d.isSurgeon) " · Surgeon" else "", style = MaterialTheme.typography.bodySmall)
                    d.bio?.takeIf { it.isNotBlank() }?.let {
                        Spacer(Modifier.height(8.dp))
                        Text(it, style = MaterialTheme.typography.bodyMedium)
                    }
                    Spacer(Modifier.height(16.dp))
                    Text("Hospitals", style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.height(8.dp))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        rowItems(d.hospitals) { h -> HospitalChip(h, selected = state.selectedHospital?.id == h.id, onClick = { vm.selectHospital(h) }) }
                    }
                    if (d.hospitals.isEmpty()) Text("No active hospital affiliation yet.", style = MaterialTheme.typography.bodySmall)

                    state.selectedHospital?.let {
                        Spacer(Modifier.height(16.dp))
                        Text("Select a date", style = MaterialTheme.typography.titleMedium)
                        Spacer(Modifier.height(8.dp))
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            rowItems(state.days) { day -> DayChip(day, selected = state.selectedDate == day.date, onClick = { vm.selectDate(day.date) }) }
                        }

                        Spacer(Modifier.height(16.dp))
                        Text("Available time slots", style = MaterialTheme.typography.titleMedium)
                        Spacer(Modifier.height(8.dp))
                        when {
                            state.loadingAvailability -> CircularProgressIndicator(Modifier.padding(16.dp))
                            state.availability == null -> Text("Pick a date to see slots.", style = MaterialTheme.typography.bodySmall)
                            state.availability!!.slots.isEmpty() -> Text("No slots configured for this date.", style = MaterialTheme.typography.bodySmall)
                            else -> LazyVerticalGrid(
                                columns = GridCells.Fixed(3),
                                modifier = Modifier.heightIn(max = 280.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                items(state.availability!!.slots) { slot ->
                                    SlotButton(slot, onClick = {
                                        val h = state.selectedHospital!!.id
                                        val date = state.selectedDate!!
                                        onBookSlot(h, date, slot.time)
                                        scope.launch { snackbarHostState.showSnackbar("Booking for ${slot.time} on $date opens in the next update.") }
                                    })
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HospitalChip(h: HospitalRefDto, selected: Boolean, onClick: () -> Unit) {
    FilterChip(selected = selected, onClick = onClick, label = { Text(h.name + (h.fee?.let { " · PKR $it" } ?: "")) })
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DayChip(day: DoctorDayDto, selected: Boolean, onClick: () -> Unit) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        enabled = day.available > 0,
        label = { Text(day.date.takeLast(5) + " (${day.available})") },
    )
}

@Composable
private fun SlotButton(slot: SlotDto, onClick: () -> Unit) {
    val bookable = slot.status == "open"
    OutlinedButton(onClick = onClick, enabled = bookable) {
        Text(slot.time, style = MaterialTheme.typography.bodySmall)
    }
}
