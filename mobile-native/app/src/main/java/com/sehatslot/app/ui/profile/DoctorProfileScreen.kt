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
fun DoctorProfileScreen(
    repository: ProfileRepository,
    onBack: () -> Unit,
    onLogout: () -> Unit,
    onSettings: () -> Unit,
) {
    val vm: ProfileViewModel = viewModel(factory = ProfileViewModelFactory(repository))
    val state by vm.state.collectAsState()

    LaunchedEffect(Unit) { vm.loadDoctorProfile() }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("My Profile") },
                actions = {
                    TextButton(onClick = onSettings) { Text("Settings") }
                    TextButton(onClick = onLogout) { Text("Log out") }
                },
            )
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding).imePadding()) {
            when {
                state.loading -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                state.doctor == null -> ProfileLoadError(state.error, onRetry = { vm.loadDoctorProfile() })
                state.editMode -> DoctorEditForm(state, vm)
                else -> DoctorViewCard(state, onEdit = { vm.setEditMode(true) })
            }
        }
    }
}

@Composable
private fun DoctorViewCard(state: ProfileUiState, onEdit: () -> Unit) {
    val d = state.doctor!!
    Column(Modifier.fillMaxSize().padding(24.dp).verticalScroll(rememberScrollState())) {
        ProfileAvatar(initial = d.fullName.firstOrNull()?.uppercase() ?: "D")
        Spacer(Modifier.height(16.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(d.fullName, modifier = Modifier.weight(1f), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.width(8.dp))
            VerificationBadge(verified = d.verified, rejected = d.rejected)
        }
        Text(d.email, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(20.dp))
        ProfileField("Doctor ID", d.doctorCode)
        ProfileField("Specialization", d.specialization)
        ProfileField("Qualifications", d.qualifications)
        ProfileField("Experience", "${d.experienceYears} years")
        ProfileField("Consultation fee", "PKR ${d.consultationFee}")
        ProfileField("Surgeon", if (d.isSurgeon) "Yes" else "No")
        d.affiliation?.takeIf { it.isNotBlank() }?.let { ProfileField("Affiliation", it) }
        d.bio?.takeIf { it.isNotBlank() }?.let { ProfileField("Bio", it) }
        Spacer(Modifier.height(24.dp))
        Button(onClick = onEdit, modifier = Modifier.fillMaxWidth()) { Text("Edit profile") }
        state.savedMessage?.let {
            Spacer(Modifier.height(12.dp))
            Text(it, color = MaterialTheme.colorScheme.primary)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun VerificationBadge(verified: Boolean, rejected: Boolean) {
    val (text, color) = when {
        rejected -> "Rejected" to MaterialTheme.colorScheme.error
        verified -> "Verified" to MaterialTheme.colorScheme.primary
        else -> "Pending verification" to MaterialTheme.colorScheme.tertiary
    }
    AssistChip(onClick = {}, label = { Text(text) }, colors = AssistChipDefaults.assistChipColors(labelColor = color))
}

@Composable
private fun DoctorEditForm(state: ProfileUiState, vm: ProfileViewModel) {
    val d = state.doctor!!
    var fullName by remember(d) { mutableStateOf(d.fullName) }
    var specialization by remember(d) { mutableStateOf(d.specialization) }
    var qualifications by remember(d) { mutableStateOf(d.qualifications) }
    var experienceText by remember(d) { mutableStateOf(d.experienceYears.toString()) }
    var bio by remember(d) { mutableStateOf(d.bio ?: "") }
    var feeText by remember(d) { mutableStateOf(d.consultationFee.toString()) }
    var isSurgeon by remember(d) { mutableStateOf(d.isSurgeon) }
    var affiliation by remember(d) { mutableStateOf(d.affiliation ?: "") }

    Column(Modifier.fillMaxSize().padding(24.dp).verticalScroll(rememberScrollState())) {
        Text("Edit Profile", style = MaterialTheme.typography.titleLarge)
        Spacer(Modifier.height(16.dp))
        OutlinedTextField(value = fullName, onValueChange = { fullName = it }, label = { Text("Full name") }, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(value = specialization, onValueChange = { specialization = it }, label = { Text("Specialization") }, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(value = qualifications, onValueChange = { qualifications = it }, label = { Text("Qualifications") }, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(
            value = experienceText, onValueChange = { experienceText = it.filter(Char::isDigit) }, label = { Text("Years of experience") },
            keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(
            value = feeText, onValueChange = { feeText = it.filter(Char::isDigit) }, label = { Text("Consultation fee (PKR)") },
            keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(value = affiliation, onValueChange = { affiliation = it }, label = { Text("Hospital / affiliation") }, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(value = bio, onValueChange = { bio = it }, label = { Text("Bio") }, minLines = 3, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(8.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Checkbox(checked = isSurgeon, onCheckedChange = { isSurgeon = it })
            Text("I am a surgeon")
        }
        state.error?.let {
            Spacer(Modifier.height(8.dp))
            Text(it, color = MaterialTheme.colorScheme.error)
        }
        Spacer(Modifier.height(24.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedButton(onClick = { vm.setEditMode(false) }, enabled = !state.saving) { Text("Cancel") }
            Button(
                onClick = {
                    vm.saveDoctorProfile(
                        fullName.trim(), specialization.trim(), qualifications.trim(),
                        experienceText.toIntOrNull() ?: -1, bio.trim(), feeText.toIntOrNull() ?: -1,
                        isSurgeon, affiliation.trim(),
                    )
                },
                enabled = !state.saving,
                modifier = Modifier.weight(1f),
            ) {
                if (state.saving) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp) else Text("Save")
            }
        }
    }
}
