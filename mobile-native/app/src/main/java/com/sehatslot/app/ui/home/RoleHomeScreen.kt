package com.sehatslot.app.ui.home

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.sehatslot.app.data.dto.UserDto

/**
 * Phase 2 placeholder landing screen per role - proves the role-gated nav graph routes correctly
 * after login/session-restore. Phase 3 replaces each of these with the real dashboard (booking,
 * queue, scanner, reports, etc.) reusing the same AuthRepository/session plumbing built here.
 */
@Composable
fun RoleHomeScreen(user: UserDto, onLogout: () -> Unit, onSettings: () -> Unit) {
    Column(Modifier.fillMaxSize().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Text("Welcome, ${user.fullName}", style = MaterialTheme.typography.headlineSmall)
        Spacer(Modifier.height(8.dp))
        Text("Role: ${roleLabel(user.role)}", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.primary)
        user.patientCode?.let { Text("Patient ID: $it") }
        user.doctorCode?.let { Text("Doctor ID: $it" + if (user.verified == false) " (pending verification)" else "") }
        Spacer(Modifier.height(32.dp))
        Text("This role's full native dashboard is built in a later phase.", style = MaterialTheme.typography.bodySmall)
        Spacer(Modifier.height(24.dp))
        TextButton(onClick = onSettings) { Text("Settings") }
        Spacer(Modifier.height(8.dp))
        OutlinedButton(onClick = onLogout) { Text("Log out") }
    }
}

private fun roleLabel(role: String) = when (role) {
    "patient" -> "Patient"; "doctor" -> "Doctor"; "receptionist" -> "Receptionist"
    "admin" -> "Hospital Admin"; "accountant" -> "Accountant"; "founder" -> "Founder"; "refund_team" -> "Refund Team"
    else -> role
}
