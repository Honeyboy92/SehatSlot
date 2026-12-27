package com.sehatslot.app.ui.staff

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.sehatslot.app.data.staff.PaymentReviewDto
import com.sehatslot.app.data.staff.RefundViewDto
import com.sehatslot.app.data.staff.StaffRepository
import com.sehatslot.app.data.staff.SubscriptionReviewDto

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AccountantHomeScreen(repository: StaffRepository, onLogout: () -> Unit) {
    val vm: AccountantViewModel = viewModel(factory = AccountantViewModelFactory(repository))
    val state by vm.state.collectAsState()

    LaunchedEffect(Unit) { vm.refreshCurrentTab() }

    var ledger by remember { mutableStateOf(false) }
    if (ledger) {
        com.sehatslot.app.ui.operations.Operations("staff/reports","Finance") { ledger=false }
        return
    }
    Scaffold(
        topBar = { TopAppBar(title = { Text("Accountant") }, actions = { com.sehatslot.app.ui.update.UpdateAction();  TextButton(onClick={ledger=true}) { Text("Ledger") }; TextButton(onClick = onLogout) { Text("Log out") } }) },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            TabRow(selectedTabIndex = state.tab.ordinal) {
                AccountantTab.entries.forEach { tab ->
                    Tab(selected = state.tab == tab, onClick = { vm.selectTab(tab) }, text = { Text(tab.name.lowercase().replaceFirstChar { it.uppercase() }) })
                }
            }
            state.message?.let {
                Spacer(Modifier.height(4.dp))
                Text(it, color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(horizontal = 16.dp))
            }
            state.error?.let {
                Spacer(Modifier.height(4.dp))
                Text(it, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(horizontal = 16.dp))
            }
            Box(Modifier.fillMaxSize()) {
                when {
                    state.loading -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                    else -> when (state.tab) {
                        AccountantTab.PAYMENTS -> PaymentsTab(state.payments, state.paymentStatus, state.decidingId, vm::setPaymentStatus, vm::decidePayment)
                        AccountantTab.SUBSCRIPTIONS -> SubscriptionsTab(state.subscriptions, state.subscriptionStatus, state.decidingId, vm::setSubscriptionStatus, vm::decideSubscription)
                        AccountantTab.REFUNDS -> RefundsTab(state.refunds, state.refundStatus, vm::setRefundStatus)
                        AccountantTab.REPORTS -> ReportsTab(state)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun StatusFilterRow(options: List<String>, selected: String, onSelect: (String) -> Unit) {
    Row(Modifier.padding(16.dp)) {
        options.forEach { s ->
            FilterChip(selected = selected == s, onClick = { onSelect(s) }, label = { Text(s) })
            Spacer(Modifier.width(8.dp))
        }
    }
}

@Composable
private fun PaymentsTab(
    payments: List<PaymentReviewDto>, status: String, decidingId: Int?,
    onStatusChange: (String) -> Unit, onDecide: (Int, Boolean, String, Int?, Boolean?) -> Unit,
) {
    Column(Modifier.fillMaxSize()) {
        StatusFilterRow(listOf("pending", "approved", "rejected"), status, onStatusChange)
        if (payments.isEmpty()) {
            Text("No $status payments.", Modifier.padding(16.dp))
        } else {
            LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                items(payments) { p -> PaymentCard(p, decidingId == p.id, onDecide) }
            }
        }
    }
}

@Composable
private fun PaymentCard(p: PaymentReviewDto, deciding: Boolean, onDecide: (Int, Boolean, String, Int?, Boolean?) -> Unit) {
    var verified by remember(p.id) { mutableStateOf(false) }
    var note by remember(p.id) { mutableStateOf("") }
    ElevatedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Text(p.patientName, fontWeight = FontWeight.SemiBold)
            Text("Dr. ${p.doctorName} - ${p.hospitalName}", style = MaterialTheme.typography.bodySmall)
            Text("${p.date} ${p.time} - Amount PKR ${p.amount}")
            Text("Reference: ${p.reference}", style = MaterialTheme.typography.bodySmall)
            if (p.status == "pending") {
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = verified, onCheckedChange = { verified = it })
                    Text("I checked this transaction ID in the provider account", style = MaterialTheme.typography.bodySmall)
                }
                OutlinedTextField(value = note, onValueChange = { note = it }, label = { Text("Note (required to reject)") }, modifier = Modifier.fillMaxWidth())
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { onDecide(p.id, true, note, p.amount, verified) }, enabled = !deciding && verified, modifier = Modifier.weight(1f)) { Text("Approve") }
                    OutlinedButton(onClick = { onDecide(p.id, false, note, null, null) }, enabled = !deciding && note.length >= 3, modifier = Modifier.weight(1f)) { Text("Reject") }
                }
            } else {
                Text("Status: ${p.status}" + (p.reviewNote?.let { " - $it" } ?: ""), style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}

@Composable
private fun SubscriptionsTab(
    subs: List<SubscriptionReviewDto>, status: String, decidingId: Int?,
    onStatusChange: (String) -> Unit, onDecide: (Int, Boolean, Int?) -> Unit,
) {
    Column(Modifier.fillMaxSize()) {
        StatusFilterRow(listOf("pending", "active", "rejected", "expired"), status, onStatusChange)
        if (subs.isEmpty()) {
            Text("No $status subscriptions.", Modifier.padding(16.dp))
        } else {
            LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                items(subs) { s ->
                    ElevatedCard(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp)) {
                            Text("${s.patientName} - ${s.plan}", fontWeight = FontWeight.SemiBold)
                            Text("PKR ${s.amount} - Ref ${s.reference}", style = MaterialTheme.typography.bodySmall)
                            if (s.status == "pending") {
                                var verified by remember(s.id) {mutableStateOf("")}
                                com.sehatslot.app.ui.operations.Input("Amount verified in provider statement",verified){verified=it}
                                Spacer(Modifier.height(8.dp))
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Button(onClick = { onDecide(s.id, true,verified.toIntOrNull()) }, enabled = verified.toIntOrNull()==s.amount && decidingId != s.id, modifier = Modifier.weight(1f)) { Text("Approve") }
                                    OutlinedButton(onClick = { onDecide(s.id, false,null) }, enabled = decidingId != s.id, modifier = Modifier.weight(1f)) { Text("Reject") }
                                }
                            } else {
                                Text("Status: ${s.status}", style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun RefundsTab(refunds: List<RefundViewDto>, status: String, onStatusChange: (String) -> Unit) {
    Column(Modifier.fillMaxSize()) {
        StatusFilterRow(listOf("pending", "approved", "processing", "processed", "rejected"), status, onStatusChange)
        Text(
            "Refund approval and payout are handled by the Refund Team - this is a read-only view.",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = 16.dp),
        )
        if (refunds.isEmpty()) {
            Text("No $status refunds.", Modifier.padding(16.dp))
        } else {
            LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                items(refunds) { r ->
                    ElevatedCard(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp)) {
                            Text("${r.patientName} - PKR ${r.refundAmount} (${r.refundPercent}%)", fontWeight = FontWeight.SemiBold)
                            Text("Reason: ${r.reason}", style = MaterialTheme.typography.bodySmall)
                            Text("Status: ${r.status}" + if (r.overdue) " - OVERDUE" else "", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ReportsTab(state: AccountantUiState) {
    val r = state.reports
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        if (r == null) {
            Text("No report data.")
            return@Column
        }
        Text("Financial Summary", style = MaterialTheme.typography.titleMedium)
        Spacer(Modifier.height(8.dp))
        ReportRow("Appointment revenue", r.summary.appointmentRevenue)
        ReportRow("Subscription revenue", r.summary.subscriptionRevenue)
        ReportRow("Refunds paid", r.summary.refundsPaid)
        ReportRow("Refunds pending", r.summary.refundsPending)
        Text("Payments awaiting verification: ${r.summary.paymentsPending}", style = MaterialTheme.typography.bodySmall)
        Spacer(Modifier.height(16.dp))
        Text("Recent Transactions", style = MaterialTheme.typography.titleMedium)
        Spacer(Modifier.height(8.dp))
        r.transactions.take(50).forEach { t ->
            Text("[${t.type}] ${t.patientName} - PKR ${t.amount} (${t.status})", style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun ReportRow(label: String, amount: Int) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label)
        Text("PKR $amount", fontWeight = FontWeight.Medium)
    }
}
