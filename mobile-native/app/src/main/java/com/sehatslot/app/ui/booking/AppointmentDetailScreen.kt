package com.sehatslot.app.ui.booking

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.sehatslot.app.data.booking.BookingRepository

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppointmentDetailScreen(repository: BookingRepository, appointmentId: Int, onBack: () -> Unit) {
    val vm: AppointmentDetailViewModel = viewModel(factory = AppointmentDetailViewModelFactory(repository, appointmentId))
    val state by vm.state.collectAsState()
    var showCancelConfirm by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) { vm.load() }

    Scaffold(topBar = { TopAppBar(title = { Text("Appointment") }, navigationIcon = { TextButton(onClick = onBack) { Text("Back") } }) }) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when {
                state.loading -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                state.detail == null -> Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(state.error ?: "Couldn't load this appointment.", color = MaterialTheme.colorScheme.error)
                    Spacer(Modifier.height(8.dp))
                    Button(onClick = { vm.load() }) { Text("Retry") }
                }
                else -> {
                    val a = state.detail!!.appointment
                    val flags = state.detail!!.flags
                    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp)) {
                        Text(a.doctorName, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
                        Text(a.specialization + " - " + a.hospitalName, style = MaterialTheme.typography.bodyMedium)
                        Spacer(Modifier.height(8.dp))
                        Text("Status: ${a.status.replace('_', ' ')}", fontWeight = FontWeight.Medium)
                        a.bookingCode?.let { Text("Booking code: $it") }
                        Text("${a.date} at ${a.time} - ${a.endTime}")
                        val discountNote = if (a.discount > 0) " (discount PKR ${a.discount})" else ""
                        Text("Fee: PKR ${a.fee}$discountNote - due PKR ${a.amountDue}")

                        state.token?.let { t ->
                            Spacer(Modifier.height(20.dp))
                            val expiry = remember(t.expiresAt) {
                                runCatching { java.time.Instant.parse(t.expiresAt).toEpochMilli() }.getOrNull()
                            }
                            var now by remember(t.tokenId) { mutableLongStateOf(System.currentTimeMillis()) }
                            LaunchedEffect(expiry, t.tokenStatus) {
                                while (expiry != null && t.tokenStatus == "active" && now < expiry) {
                                    kotlinx.coroutines.delay(1000)
                                    now = System.currentTimeMillis()
                                }
                            }
                            Card(Modifier.fillMaxWidth()) {
                                Column(Modifier.fillMaxWidth().padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                    Text("Token ${t.tokenNumber}", style = MaterialTheme.typography.titleLarge)
                                    if (t.tokenStatus == "active" && expiry != null && expiry > now) {
                                        Text("Verification code")
                                        Text(t.verificationCode, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                                        QrImage(t.qr)
                                        val seconds = (expiry - now + 999) / 1000
                                        Text("%02d:%02d remaining".format(seconds / 60, seconds % 60))
                                        Text("Show this code once at reception.")
                                    } else {
                                        Text(when {
                                            t.tokenStatus != "active" -> "Status: ${t.tokenStatus}"
                                            expiry == null -> "Unable to confirm expiry."
                                            else -> "Expired. Check Refunds for eligible requests."
                                        })
                                    }
                                    TextButton(onClick = { vm.load() }) { Text("Refresh status") }
                                }
                            }
                        }

                        if (a.status == "confirmed" && state.token == null) {
                            Spacer(Modifier.height(12.dp))
                            Text("Token unavailable. Refresh to check its status.")
                            TextButton(onClick = { vm.load() }) { Text("Retry") }
                        }

                        a.refundStatus?.let { rs ->
                            Spacer(Modifier.height(16.dp))
                            Text("Refund", style = MaterialTheme.typography.titleMedium)
                            Text("Status: $rs" + (a.refundAmount?.let { " - PKR $it" } ?: ""), style = MaterialTheme.typography.bodySmall)
                        }

                        state.message?.let {
                            Spacer(Modifier.height(12.dp))
                            Text(it, color = MaterialTheme.colorScheme.primary)
                        }
                        state.error?.let {
                            Spacer(Modifier.height(12.dp))
                            Text(it, color = MaterialTheme.colorScheme.error)
                        }

                        Spacer(Modifier.height(20.dp))
                        if (flags.canCancel) {
                            Button(onClick = { showCancelConfirm = true }, enabled = !state.cancelling, modifier = Modifier.fillMaxWidth()) {
                                if (state.cancelling) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp) else Text("Cancel Appointment")
                            }
                        }
                        if (flags.cancelNote.isNotBlank()) {
                            Spacer(Modifier.height(8.dp))
                            Text(flags.cancelNote, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    }

    if (showCancelConfirm) {
        AlertDialog(
            onDismissRequest = { showCancelConfirm = false },
            title = { Text("Cancel this appointment?") },
            text = { Text(state.detail?.flags?.cancelNote ?: "This cannot be undone.") },
            confirmButton = { TextButton(onClick = { showCancelConfirm = false; vm.cancel("Cancelled by patient") }) { Text("Cancel booking") } },
            dismissButton = { TextButton(onClick = { showCancelConfirm = false }) { Text("Keep it") } },
        )
    }
}

@Composable
private fun QrImage(base64DataUrl: String) {
    val bitmap = remember(base64DataUrl) {
        runCatching {
            val b64 = base64DataUrl.substringAfter(",")
            val bytes = Base64.decode(b64, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        }.getOrNull()
    }
    bitmap?.let { Image(it.asImageBitmap(), contentDescription = "Appointment QR token", modifier = Modifier.size(180.dp)) }
}
