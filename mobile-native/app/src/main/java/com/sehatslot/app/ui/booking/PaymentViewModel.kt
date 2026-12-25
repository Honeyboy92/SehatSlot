package com.sehatslot.app.ui.booking

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.booking.BookingRepository
import com.sehatslot.app.data.booking.PaymentMethodDto
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.File

data class PaymentUiState(
    val loadingMethods: Boolean = true,
    val methods: List<PaymentMethodDto> = emptyList(),
    val selectedMethod: PaymentMethodDto? = null,
    val reference: String = "",
    val payerAccount: String = "",
    val screenshotPath: String? = null,
    val secondsLeft: Int,
    val submitting: Boolean = false,
    val submitted: Boolean = false,
    val expired: Boolean = false,
    val error: String? = null,
)

/** Covers requirements #4 (temporary reservation + expiry), #5 (never confirmed before payment
 * verification - this screen only ever submits evidence, it never flips the appointment to
 * confirmed itself), and #6 (reusing the existing payment submission flow, patient.ts's
 * POST /appointments/:id/pay, unchanged). */
class PaymentViewModel(
    private val repository: BookingRepository,
    private val appointmentId: Int,
    holdMinutes: Int,
) : ViewModel() {
    private val _state = MutableStateFlow(PaymentUiState(secondsLeft = holdMinutes * 60))
    val state: StateFlow<PaymentUiState> = _state.asStateFlow()

    fun start() {
        loadMethods()
        viewModelScope.launch {
            while (_state.value.secondsLeft > 0 && !_state.value.submitted) {
                delay(1000)
                _state.update { it.copy(secondsLeft = (it.secondsLeft - 1).coerceAtLeast(0)) }
            }
            if (!_state.value.submitted) _state.update { it.copy(expired = true) }
        }
    }

    private fun loadMethods() {
        viewModelScope.launch {
            repository.getPaymentMethods().fold(
                onSuccess = { list -> _state.update { it.copy(loadingMethods = false, methods = list, selectedMethod = list.firstOrNull()) } },
                onFailure = { e -> _state.update { it.copy(loadingMethods = false, error = e.message) } },
            )
        }
    }

    fun selectMethod(m: PaymentMethodDto) = _state.update { it.copy(selectedMethod = m) }
    fun onReferenceChange(v: String) = _state.update { it.copy(reference = v) }
    fun onPayerAccountChange(v: String) = _state.update { it.copy(payerAccount = v) }
    fun onScreenshotPicked(path: String) = _state.update { it.copy(screenshotPath = path, error = null) }

    fun submit() {
        val s = _state.value
        val method = s.selectedMethod
        if (method == null) { _state.update { it.copy(error = "Choose a payment method.") }; return }
        if (s.reference.isBlank() || s.reference.length < 4) { _state.update { it.copy(error = "Enter the transaction/reference number.") }; return }
        if (s.screenshotPath == null) { _state.update { it.copy(error = "Attach a screenshot of your payment.") }; return }
        _state.update { it.copy(submitting = true, error = null) }
        viewModelScope.launch {
            repository.submitPayment(appointmentId, method.id, s.reference.trim(), s.payerAccount.trim().ifBlank { null }, null, File(s.screenshotPath)).fold(
                onSuccess = { _state.update { it.copy(submitting = false, submitted = true) } },
                // Covers "payment fails after a temporary reservation" and "reservation expired
                // before payment completion" - both come back as the server's own 409 message
                // (SLOT_MESSAGES / booking.ts), shown verbatim rather than retried silently.
                onFailure = { e -> _state.update { it.copy(submitting = false, error = e.message) } },
            )
        }
    }
}

class PaymentViewModelFactory(
    private val repository: BookingRepository,
    private val appointmentId: Int,
    private val holdMinutes: Int,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = PaymentViewModel(repository, appointmentId, holdMinutes) as T
}
