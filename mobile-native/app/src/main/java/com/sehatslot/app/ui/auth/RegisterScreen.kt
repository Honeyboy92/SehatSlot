package com.sehatslot.app.ui.auth

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp

private enum class RegisterRole { PATIENT, DOCTOR }

@Composable
fun RegisterScreen(vm: AuthViewModel, onBackToLogin: () -> Unit) {
    val ui by vm.ui.collectAsState()
    var role by remember { mutableStateOf(RegisterRole.PATIENT) }

    var fullName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var age by remember { mutableStateOf("") }
    var specialization by remember { mutableStateOf("") }
    var qualifications by remember { mutableStateOf("") }
    var affiliation by remember { mutableStateOf("") }
    var experienceYears by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }

    val pendingEmail = ui.pendingVerificationEmail
    val doctorNotice = ui.doctorRegistrationNotice

    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(24.dp)) {
        Text("Create account", style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.primary)
        Spacer(Modifier.height(16.dp))

        if (doctorNotice != null) {
            // Doctors are never auto-logged-in (founder must verify them first) - confirmed against the real backend.
            Text(doctorNotice)
            Spacer(Modifier.height(20.dp))
            Button(onClick = { vm.dismissDoctorNotice(); onBackToLogin() }, modifier = Modifier.fillMaxWidth()) { Text("Back to login") }
            return@Column
        }

        if (pendingEmail != null) {
            Text("We sent a 6-digit code to $pendingEmail. Enter it below to finish creating your account.")
            Spacer(Modifier.height(16.dp))
            OutlinedTextField(value = code, onValueChange = { code = it }, label = { Text("Verification code") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            if (ui.error != null) { Spacer(Modifier.height(8.dp)); Text(ui.error!!, color = MaterialTheme.colorScheme.error) }
            Spacer(Modifier.height(16.dp))
            Button(onClick = { vm.verifyCode(pendingEmail, code) }, enabled = !ui.loading, modifier = Modifier.fillMaxWidth()) {
                if (ui.loading) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Text("Verify & finish")
            }
            return@Column
        }

        SingleChoiceSegmented(role) { role = it; vm.clearError() }
        Spacer(Modifier.height(16.dp))

        Field("Full name", fullName) { fullName = it }
        Field("Email", email) { email = it }
        OutlinedTextField(value = password, onValueChange = { password = it }, label = { Text("Password (min 12 characters)") }, singleLine = true, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth().padding(top = 10.dp))

        if (role == RegisterRole.PATIENT) {
            Field("Age", age, isNumber = true) { age = it }
        } else {
            Spacer(Modifier.height(16.dp))
            Text("Professional details",style=MaterialTheme.typography.titleMedium)
            Text("Your profile will be reviewed before you can accept appointments.",style=MaterialTheme.typography.bodySmall)
            Field("Specialization", specialization) { specialization = it }
            Field("Qualifications", qualifications) { qualifications = it }
            Field("Hospital / clinic affiliation", affiliation) { affiliation = it }
            Field("Years of experience", experienceYears, isNumber = true) { experienceYears = it }
        }

        if (ui.error != null) { Spacer(Modifier.height(8.dp)); Text(ui.error!!, color = MaterialTheme.colorScheme.error) }

        Spacer(Modifier.height(20.dp))
        Button(
            onClick = {
                if (role == RegisterRole.PATIENT) vm.registerPatient(fullName, email, password, age)
                else vm.registerDoctor(fullName, email, password, specialization, qualifications, affiliation, experienceYears)
            },
            enabled = !ui.loading,
            modifier = Modifier.fillMaxWidth().height(48.dp),
        ) {
            if (ui.loading) CircularProgressIndicator(Modifier.size(20.dp), color = MaterialTheme.colorScheme.onPrimary, strokeWidth = 2.dp)
            else Text(if (role == RegisterRole.PATIENT) "Create patient account" else "Create doctor account")
        }

        Spacer(Modifier.height(12.dp))
        TextButton(onClick = onBackToLogin) { Text("Already have an account? Log in") }
    }
}

@Composable
private fun SingleChoiceSegmented(selected: RegisterRole, onSelect: (RegisterRole) -> Unit) {
    Row(Modifier.fillMaxWidth()) {
        RegisterRole.entries.forEachIndexed { i, r ->
            val label = if (r == RegisterRole.PATIENT) "I'm a Patient" else "I'm a Doctor"
            FilterChip(selected = selected == r, onClick = { onSelect(r) }, label = { Text(label) }, modifier = Modifier.weight(1f).padding(end = if (i == 0) 8.dp else 0.dp))
        }
    }
}

@Composable
private fun Field(label: String, value: String, isNumber: Boolean = false, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = value, onValueChange = onChange, label = { Text(label) }, singleLine = true,
        keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(
            keyboardType = if (isNumber) androidx.compose.ui.text.input.KeyboardType.Number else androidx.compose.ui.text.input.KeyboardType.Text,
        ),
        modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
    )
}
