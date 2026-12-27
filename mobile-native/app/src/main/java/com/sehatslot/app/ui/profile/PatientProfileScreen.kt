package com.sehatslot.app.ui.profile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.sehatslot.app.data.profile.ProfileRepository

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PatientProfileScreen(
    repository: ProfileRepository,
    onBack: () -> Unit,
    onLogout: () -> Unit,
    onSettings: () -> Unit,
    onFindDoctors: () -> Unit,
    onMyAppointments: () -> Unit,
    onMyPayments: () -> Unit,
) {
    val vm: ProfileViewModel = viewModel(factory = ProfileViewModelFactory(repository))
    val state by vm.state.collectAsState()

    var section by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf("") }
    if(section.isNotBlank()){
        androidx.activity.compose.BackHandler { section="" }
        com.sehatslot.app.ui.operations.Operations(section,when(section){
            "patient/chats" -> "Messages"
            "patient/complaints" -> "Support"
            else -> "Membership"
        }){section=""}
        return
    }
    LaunchedEffect(Unit) { vm.loadPatientProfile() }

    if (state.editMode) {
        androidx.activity.compose.BackHandler { if (!state.saving) vm.setEditMode(false) }
    }
    Scaffold { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(horizontal = 16.dp)) {
            Row(Modifier.fillMaxWidth().heightIn(min = 56.dp), verticalAlignment = Alignment.CenterVertically) {
                androidx.compose.foundation.Image(
                    androidx.compose.ui.res.painterResource(com.sehatslot.app.R.drawable.brand),
                    null, Modifier.size(32.dp)
                )
                Spacer(Modifier.width(10.dp))
                Text("My health", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                if (!state.editMode) TextButton(onClick = onLogout) { Text("Log out") }
            }
            if (state.editMode && state.patient != null) {
                PatientEditForm(state, vm)
            } else {
                Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    val patient = state.patient
                    if (patient != null) {
                        Surface(shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.primaryContainer) {
                            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 6.dp, top = 10.dp, bottom = 10.dp),
                                verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(patient.fullName, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                    Text("ID ${patient.patientCode}  /  Age ${patient.age}", style = MaterialTheme.typography.bodySmall)
                                }
                                TextButton(onClick = { vm.setEditMode(true) }) { Text("Edit profile") }
                            }
                        }
                    } else if (state.loading) {
                        LinearProgressIndicator(Modifier.fillMaxWidth())
                    } else {
                        Text(state.error ?: "Could not load profile", color = MaterialTheme.colorScheme.error)
                        OutlinedButton(onClick = { vm.loadPatientProfile() }) { Text("Retry") }
                    }
                    state.savedMessage?.let { Text(it, color = MaterialTheme.colorScheme.primary) }
                    Button(onClick = onFindDoctors, modifier = Modifier.fillMaxWidth().heightIn(min = 54.dp),
                        shape = MaterialTheme.shapes.medium) {
                        Icon(Icons.Filled.Search, null)
                        Spacer(Modifier.width(8.dp))
                        Text("Find Doctors", style = MaterialTheme.typography.titleMedium)
                    }
                    PatientShortcuts(listOf(
                        Shortcut("Appointments", Icons.Filled.DateRange, onMyAppointments),
                        Shortcut("Messages", Icons.Filled.Email) { section = "patient/chats" },
                        Shortcut("Payments", Icons.Filled.List, onMyPayments),
                        Shortcut("Membership", Icons.Filled.Star) { section = "patient/subscriptions" },
                        Shortcut("Support", Icons.Filled.Phone) { section = "patient/complaints" },
                        Shortcut("Settings", Icons.Filled.Settings, onSettings)
                    ))
                    state.subscription?.let { sub ->
                        Text("${sub.plan} membership", fontWeight = FontWeight.SemiBold)
                        Text("${sub.discountPercent}% off bookings - valid ${sub.startsAt.take(10)} to ${sub.endsAt.take(10)}",
                            style = MaterialTheme.typography.bodySmall)
                    }
                    HorizontalDivider()
                    patient?.let { Text(it.email, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    com.sehatslot.app.ui.update.UpdateAction(fullLabel = true)
                }
            }
        }
    }
}

private data class Shortcut(val label: String, val icon: ImageVector, val open: () -> Unit)

@Composable
private fun PatientShortcuts(items: List<Shortcut>) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val columns = (maxWidth.value / (140f * LocalDensity.current.fontScale.coerceAtLeast(1f))).toInt().coerceIn(1, 3)
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items.chunked(columns).forEach { group ->
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    group.forEach { item ->
                        OutlinedCard(onClick = item.open, modifier = Modifier.weight(1f).fillMaxHeight(),
                            shape = MaterialTheme.shapes.medium) {
                            Column(Modifier.fillMaxWidth().heightIn(min = 76.dp).padding(8.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.Center) {
                                Icon(item.icon, null, tint = MaterialTheme.colorScheme.primary)
                                Spacer(Modifier.height(5.dp))
                                Text(item.label, style = MaterialTheme.typography.labelLarge,
                                    textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PatientEditForm(state: ProfileUiState, vm: ProfileViewModel) {
    val p = state.patient!!
    var fullName by remember(p) { mutableStateOf(p.fullName) }
    var ageText by remember(p) { mutableStateOf(p.age.toString()) }

    Column(Modifier.fillMaxSize().padding(24.dp).verticalScroll(rememberScrollState())) {
        Text("Edit Profile", style = MaterialTheme.typography.titleLarge)
        Spacer(Modifier.height(16.dp))
        OutlinedTextField(value = fullName, onValueChange = { fullName = it }, label = { Text("Full name") }, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(
            value = ageText, onValueChange = { ageText = it.filter(Char::isDigit) }, label = { Text("Age") },
            keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth(),
        )
        state.error?.let {
            Spacer(Modifier.height(12.dp))
            Text(it, color = MaterialTheme.colorScheme.error)
        }
        Spacer(Modifier.height(24.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedButton(onClick = { vm.setEditMode(false) }, enabled = !state.saving) { Text("Cancel") }
            Button(
                onClick = { vm.savePatientProfile(fullName.trim(), ageText.toIntOrNull() ?: -1) },
                enabled = !state.saving,
                modifier = Modifier.weight(1f),
            ) {
                if (state.saving) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp) else Text("Save")
            }
        }
    }
}
