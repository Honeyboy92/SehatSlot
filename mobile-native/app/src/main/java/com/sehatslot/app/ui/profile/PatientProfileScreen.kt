package com.sehatslot.app.ui.profile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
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
    var menuOpen by remember { mutableStateOf(false) }

    var section by remember { mutableStateOf("") }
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

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("My Profile") },
                actions = {
                    TextButton(onClick = onFindDoctors) { Text("Find Doctors") }
                    Box {
                        IconButton(onClick = { menuOpen = true }) { Text("⋮", style = MaterialTheme.typography.titleLarge) }
                        DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                            DropdownMenuItem(text = { Text("Appointments") }, onClick = { menuOpen = false; onMyAppointments() })
                            DropdownMenuItem(text = { Text("Messages") }, onClick={menuOpen=false; section="patient/chats"})
                            DropdownMenuItem(text = { Text("Membership") }, onClick={menuOpen=false; section="patient/subscriptions"})
                            DropdownMenuItem(text = { Text("Support") }, onClick={menuOpen=false; section="patient/complaints"})
                            DropdownMenuItem(text = { Text("Payments") }, onClick = { menuOpen = false; onMyPayments() })
                            DropdownMenuItem(text = { Text("Settings") }, onClick = { menuOpen = false; onSettings() })
                            DropdownMenuItem(text = { Text("Log out") }, onClick = { menuOpen = false; onLogout() })
                        }
                    }
                },
            )
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when {
                state.loading -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                state.patient == null -> ProfileLoadError(state.error, onRetry = { vm.loadPatientProfile() })
                state.editMode -> PatientEditForm(state, vm)
                else -> PatientViewCard(state, onEdit = { vm.setEditMode(true) })
            }
        }
    }
}

@Composable
private fun PatientViewCard(state: ProfileUiState, onEdit: () -> Unit) {
    val p = state.patient!!
    Column(Modifier.fillMaxSize().padding(24.dp).verticalScroll(rememberScrollState())) {
        ProfileAvatar(initial = p.fullName.firstOrNull()?.uppercase() ?: "P")
        Spacer(Modifier.height(16.dp))
        Text(p.fullName, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
        Text(p.email, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(20.dp))
        ProfileField("Patient ID", p.patientCode)
        ProfileField("Age", p.age.toString())
        state.subscription?.let { sub ->
            Spacer(Modifier.height(12.dp))
            ElevatedCard(colors = CardDefaults.elevatedCardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                Column(Modifier.padding(16.dp)) {
                    Text("Subscription: ${sub.plan}", fontWeight = FontWeight.Medium)
                    Text("${sub.discountPercent}% off bookings - valid ${sub.startsAt.take(10)} to ${sub.endsAt.take(10)}", style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        Spacer(Modifier.height(24.dp))
        Button(onClick = onEdit, modifier = Modifier.fillMaxWidth()) { Text("Edit profile") }
        state.savedMessage?.let {
            Spacer(Modifier.height(12.dp))
            Text(it, color = MaterialTheme.colorScheme.primary)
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
