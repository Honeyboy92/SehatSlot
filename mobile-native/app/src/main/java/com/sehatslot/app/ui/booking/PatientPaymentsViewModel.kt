package com.sehatslot.app.ui.booking

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.booking.BookingRepository
import com.sehatslot.app.data.booking.PatientPaymentDto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class PatientPaymentsUiState(val loading: Boolean = true, val payments: List<PatientPaymentDto> = emptyList(), val error: String? = null)

class PatientPaymentsViewModel(private val repository: BookingRepository) : ViewModel() {
    private val _state = MutableStateFlow(PatientPaymentsUiState())
    val state: StateFlow<PatientPaymentsUiState> = _state.asStateFlow()

    fun load() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getPayments().fold(
                onSuccess = { r -> _state.update { it.copy(loading = false, payments = r.payments) } },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }
}

class PatientPaymentsViewModelFactory(private val repository: BookingRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = PatientPaymentsViewModel(repository) as T
}
