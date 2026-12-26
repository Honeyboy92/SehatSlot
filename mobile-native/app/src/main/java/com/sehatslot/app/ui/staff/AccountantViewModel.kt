package com.sehatslot.app.ui.staff

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.staff.PaymentReviewDto
import com.sehatslot.app.data.staff.ReportsResponse
import com.sehatslot.app.data.staff.RefundViewDto
import com.sehatslot.app.data.staff.StaffRepository
import com.sehatslot.app.data.staff.SubscriptionReviewDto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class AccountantTab { PAYMENTS, SUBSCRIPTIONS, REFUNDS, REPORTS }

data class AccountantUiState(
    val tab: AccountantTab = AccountantTab.PAYMENTS,
    val loading: Boolean = true,
    val paymentStatus: String = "pending",
    val payments: List<PaymentReviewDto> = emptyList(),
    val subscriptionStatus: String = "pending",
    val subscriptions: List<SubscriptionReviewDto> = emptyList(),
    val refundStatus: String = "pending",
    val refunds: List<RefundViewDto> = emptyList(),
    val reports: ReportsResponse? = null,
    val decidingId: Int? = null,
    val error: String? = null,
    val message: String? = null,
)

/** Milestone 4/8: payment verification + refund visibility + financial reports for the Accountant
 * role (server/src/routes/staff.ts). Refund *approval* intentionally stays with the existing,
 * separate Refund Team role (routes/refunds.ts) - the accountant view here is read-only for
 * refunds by backend design (staff.ts's own comment: "Refunds are approved, paid and verified by
 * the Refund Team; the accountant has a read-only view"), so this screen does not add refund
 * action buttons that the backend would reject anyway. */
class AccountantViewModel(private val repository: StaffRepository) : ViewModel() {
    private val _state = MutableStateFlow(AccountantUiState())
    val state: StateFlow<AccountantUiState> = _state.asStateFlow()

    fun selectTab(tab: AccountantTab) {
        _state.update { it.copy(tab = tab) }
        refreshCurrentTab()
    }

    fun refreshCurrentTab() {
        when (_state.value.tab) {
            AccountantTab.PAYMENTS -> loadPayments(_state.value.paymentStatus)
            AccountantTab.SUBSCRIPTIONS -> loadSubscriptions(_state.value.subscriptionStatus)
            AccountantTab.REFUNDS -> loadRefunds(_state.value.refundStatus)
            AccountantTab.REPORTS -> loadReports()
        }
    }

    fun setPaymentStatus(status: String) { _state.update { it.copy(paymentStatus = status) }; loadPayments(status) }
    fun setSubscriptionStatus(status: String) { _state.update { it.copy(subscriptionStatus = status) }; loadSubscriptions(status) }
    fun setRefundStatus(status: String) { _state.update { it.copy(refundStatus = status) }; loadRefunds(status) }

    private fun loadPayments(status: String) {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getPayments(status).fold(
                onSuccess = { list -> _state.update { it.copy(loading = false, payments = list) } },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    private fun loadSubscriptions(status: String) {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getSubscriptions(status).fold(
                onSuccess = { list -> _state.update { it.copy(loading = false, subscriptions = list) } },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    private fun loadRefunds(status: String) {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getRefunds(status).fold(
                onSuccess = { list -> _state.update { it.copy(loading = false, refunds = list) } },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    private fun loadReports() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getReports(null, null).fold(
                onSuccess = { r -> _state.update { it.copy(loading = false, reports = r) } },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    fun decidePayment(id: Int, approve: Boolean, note: String, receivedAmount: Int?, verifiedInProvider: Boolean?) {
        _state.update { it.copy(decidingId = id, error = null, message = null) }
        viewModelScope.launch {
            repository.decidePayment(id, approve, note, receivedAmount, verifiedInProvider).fold(
                onSuccess = {
                    _state.update { it.copy(decidingId = null, message = if (approve) "Payment approved." else "Payment rejected.") }
                    loadPayments(_state.value.paymentStatus)
                },
                // A duplicate decision attempt (e.g. a double-tap) surfaces the server's real 409
                // "already reviewed" conflict here rather than silently succeeding twice.
                onFailure = { e -> _state.update { it.copy(decidingId = null, error = e.message) } },
            )
        }
    }

    fun decideSubscription(id: Int, approve: Boolean, amount:Int?) {
        _state.update { it.copy(decidingId = id, error = null, message = null) }
        viewModelScope.launch {
            repository.decideSubscription(id, approve, amount).fold(
                onSuccess = {
                    _state.update { it.copy(decidingId = null, message = if (approve) "Subscription approved." else "Subscription rejected.") }
                    loadSubscriptions(_state.value.subscriptionStatus)
                },
                onFailure = { e -> _state.update { it.copy(decidingId = null, error = e.message) } },
            )
        }
    }
}

class AccountantViewModelFactory(private val repository: StaffRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = AccountantViewModel(repository) as T
}
