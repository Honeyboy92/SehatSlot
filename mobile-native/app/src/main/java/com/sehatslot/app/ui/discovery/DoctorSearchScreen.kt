package com.sehatslot.app.ui.discovery

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.sehatslot.app.data.discovery.DiscoveryRepository
import com.sehatslot.app.data.discovery.DoctorSummaryDto

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorSearchScreen(repository: DiscoveryRepository, onBack: () -> Unit, onOpenDoctor: (Int) -> Unit) {
    val vm: DoctorSearchViewModel = viewModel(factory = DoctorSearchViewModelFactory(repository))
    val state by vm.state.collectAsState()

    LaunchedEffect(Unit) { vm.start() }

    Scaffold(topBar = { TopAppBar(title = { Text("Find a doctor") }, navigationIcon = { TextButton(onClick=onBack){Text("Back")} }) }) { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            OutlinedTextField(
                value = state.query,
                onValueChange = vm::onQueryChange,
                label = { Text("Doctor, specialty or hospital") },
                trailingIcon = { if(state.query.isNotEmpty()) TextButton(onClick={vm.onQueryChange("")}){ Text("Clear") } },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().padding(16.dp),
            )
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
                FilterChip(selected = state.specialization == null, onClick = { vm.onSpecializationChange(null) }, label = { Text("All") })
                Spacer(Modifier.width(8.dp))
                state.specializations.forEach { spec ->
                    FilterChip(selected = state.specialization == spec, onClick = { vm.onSpecializationChange(spec) }, label = { Text(spec) })
                    Spacer(Modifier.width(8.dp))
                }
            }
            Spacer(Modifier.height(8.dp))
            when {
                state.loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                state.error != null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(state.error ?: "", color = MaterialTheme.colorScheme.error)
                        Spacer(Modifier.height(8.dp))
                        Button(onClick = { vm.search() }) { Text("Retry") }
                    }
                }
                state.doctors.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(Modifier.padding(20.dp),horizontalAlignment=Alignment.CenterHorizontally){
                        Text("No matching doctors",style=MaterialTheme.typography.titleMedium)
                        TextButton(onClick=vm::reset){Text("Reset search and filters")}
                    }
                }
                else -> LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    item {
                        val count = state.doctors.size
                        Text(if (count == 1) "1 doctor found" else "$count doctors found",
                            style = MaterialTheme.typography.titleSmall,
                            color = MaterialTheme.colorScheme.primary)
                    }
                    items(state.doctors) { doc -> DoctorCard(doc, onClick = { onOpenDoctor(doc.id) }) }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DoctorCard(doc: DoctorSummaryDto, onClick: () -> Unit) {
    ElevatedCard(onClick = onClick, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(18.dp),verticalArrangement=Arrangement.spacedBy(5.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(doc.fullName, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                if (doc.featured) Surface(shape=MaterialTheme.shapes.small,color=MaterialTheme.colorScheme.primaryContainer){Text("Featured",Modifier.padding(6.dp),style=MaterialTheme.typography.labelMedium)}
            }
            Text(doc.specialization, color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodyMedium)
            Text("${doc.experienceYears} yrs experience" + if (doc.isSurgeon) " · Surgeon" else "", style = MaterialTheme.typography.bodySmall)
            doc.hospitals.firstOrNull()?.let {
                Text(it.name + if (doc.hospitals.size > 1) " +${doc.hospitals.size - 1} more" else "", style = MaterialTheme.typography.bodySmall)
            }
            Spacer(Modifier.height(8.dp))
            Divider()
            Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                Text("From PKR ${doc.minFee ?: doc.consultationFee}", fontWeight = FontWeight.Medium)
                doc.nextAvailable?.let { Text("Next: ${it.date} ${it.time}", style = MaterialTheme.typography.bodySmall) }
                    ?: Text("No upcoming slots", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("View profile and slots",color=MaterialTheme.colorScheme.primary,style=MaterialTheme.typography.labelLarge)
            }
        }
    }
}
