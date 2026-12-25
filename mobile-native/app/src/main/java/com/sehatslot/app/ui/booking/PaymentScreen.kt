package com.sehatslot.app.ui.booking

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.sehatslot.app.data.booking.BookingRepository
import com.sehatslot.app.data.booking.PaymentMethodDto
import java.io.File

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PaymentScreen(
    repository: BookingRepository,
    appointmentId: Int,
    amountDue: Int,
    holdMinutes: Int,
    onBack: () -> Unit,
    onSubmitted: () -> Unit,
    onExpiredRestart: () -> Unit,
) {
    val vm: PaymentViewModel = viewModel(factory = PaymentViewModelFactory(repository, appointmentId, holdMinutes))
    val state by vm.state.collectAsState()
    val context = LocalContext.current

    LaunchedEffect(Unit) { vm.start() }
    LaunchedEffect(state.submitted) { if (state.submitted) onSubmitted() }

    val pickImage = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        uri?.let {
            val file = copyUriToCache(context, it)
            if (file != null) vm.onScreenshotPicked(file.absolutePath)
        }
    }

    Scaffold(topBar = { TopAppBar(title = { Text("Payment") }, navigationIcon = { TextButton(onClick = onBack) { Text("Back") } }) }) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            if (state.expired) {
                Column(Modifier.align(Alignment.Center).padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("Your reservation hold has expired and the slot was released.", color = MaterialTheme.colorScheme.error)
                    Spacer(Modifier.height(12.dp))
                    Button(onClick = onExpiredRestart) { Text("Pick another slot") }
                }
            } else {
                Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp)) {
                    val minutes = state.secondsLeft / 60
                    val seconds = state.secondsLeft % 60
                    AssistChip(onClick = {}, label = { Text("Reservation expires in %d:%02d".format(minutes, seconds)) })
                    Spacer(Modifier.height(12.dp))
                    Text("Amount due: PKR $amountDue", style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.height(16.dp))

                    if (state.loadingMethods) {
                        CircularProgressIndicator()
                    } else {
                        Text("Payment method", style = MaterialTheme.typography.titleSmall)
                        Spacer(Modifier.height(8.dp))
                        state.methods.forEach { m -> PaymentMethodRow(m, selected = state.selectedMethod?.id == m.id, onClick = { vm.selectMethod(m) }) }

                        state.selectedMethod?.let { m ->
                            Spacer(Modifier.height(12.dp))
                            ElevatedCard(Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(16.dp)) {
                                    m.accountTitle?.let { Text("Account title: $it") }
                                    m.accountNumber?.let { Text("Account number: $it") }
                                    m.bankName?.let { Text("Bank: $it") }
                                    m.instructions?.takeIf { it.isNotBlank() }?.let {
                                        Spacer(Modifier.height(6.dp))
                                        Text(it, style = MaterialTheme.typography.bodySmall)
                                    }
                                }
                            }
                        }

                        Spacer(Modifier.height(16.dp))
                        OutlinedTextField(
                            value = state.reference, onValueChange = vm::onReferenceChange,
                            label = { Text("Transaction / reference number") }, modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(12.dp))
                        OutlinedTextField(
                            value = state.payerAccount, onValueChange = vm::onPayerAccountChange,
                            label = { Text("Your account / number (optional)") }, modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(12.dp))
                        OutlinedButton(onClick = { pickImage.launch("image/*") }, modifier = Modifier.fillMaxWidth()) {
                            Text(if (state.screenshotPath == null) "Attach payment screenshot" else "Screenshot attached - tap to change")
                        }

                        state.error?.let {
                            Spacer(Modifier.height(12.dp))
                            Text(it, color = MaterialTheme.colorScheme.error)
                        }
                        Spacer(Modifier.height(20.dp))
                        Button(onClick = { vm.submit() }, enabled = !state.submitting, modifier = Modifier.fillMaxWidth()) {
                            if (state.submitting) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp) else Text("Submit Payment")
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PaymentMethodRow(m: PaymentMethodDto, selected: Boolean, onClick: () -> Unit) {
    FilterChip(selected = selected, onClick = onClick, label = { Text("${m.name} (${m.kind})") }, modifier = Modifier.padding(vertical = 2.dp))
}

private fun copyUriToCache(context: android.content.Context, uri: Uri): File? = runCatching {
    val input = context.contentResolver.openInputStream(uri) ?: return null
    val file = File(context.cacheDir, "payment_screenshot_${System.currentTimeMillis()}.jpg")
    input.use { inStream -> file.outputStream().use { out -> inStream.copyTo(out) } }
    file
}.getOrNull()
