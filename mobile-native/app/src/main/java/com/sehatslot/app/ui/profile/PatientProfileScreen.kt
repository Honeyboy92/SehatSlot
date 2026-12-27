package com.sehatslot.app.ui.profile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import com.sehatslot.app.ui.dashboard.*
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
    if(section=="karachi-map") {
        com.sehatslot.app.ui.discovery.KarachiMapScreen { section="" }
        return
    }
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
    if (state.editMode && state.patient != null) {
        Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding()) { PatientEditForm(state,vm) }
        return
    }
    val p = state.patient
    val visits = Tile("Appointments", Icons.Filled.DateRange, onMyAppointments)
    Dashboard(
        name = p?.fullName ?: "My health",
        role = if (p == null) "Patient" else "Patient  /  ${p.patientCode}  /  Age ${p.age}",
        actions = listOfNotNull(
            Tile("Find Doctors", Icons.Filled.Search, onFindDoctors),
            visits,
            Tile("Messages", Icons.Filled.Email) { section = "patient/chats" },
            Tile("Payments", Icons.Filled.List, onMyPayments),
            Tile("Membership", Icons.Filled.Star) { section = "patient/subscriptions" },
            Tile("Karachi map", Icons.Filled.LocationOn) { section = "karachi-map" },
            Tile("Support", Icons.Filled.Phone) { section = "patient/complaints" },
            if (p != null) Tile("Edit profile", Icons.Filled.Edit) { vm.setEditMode(true) } else null
        ),
        primary = visits.copy(label = "My visits"), settings = onSettings, logout = onLogout
    ) {
        if (state.loading) LinearProgressIndicator(Modifier.fillMaxWidth())
        if (p == null && !state.loading) {
            Text(state.error ?: "Could not load profile", color = MaterialTheme.colorScheme.error)
            OutlinedButton(onClick = { vm.loadPatientProfile() }) { Text("Retry") }
        }
        state.savedMessage?.let { Text(it, color = MaterialTheme.colorScheme.primary) }
        state.subscription?.let { sub ->
            Text("${sub.plan} membership", fontWeight = FontWeight.SemiBold)
            Text("${sub.discountPercent}% off bookings - valid ${sub.startsAt.take(10)} to ${sub.endsAt.take(10)}",
                style = MaterialTheme.typography.bodySmall)
        }
        p?.let { Text(it.email, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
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
