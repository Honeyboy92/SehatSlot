package com.sehatslot.app.ui.doctor

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.doctor.DoctorAppointmentDetailResponse
import com.sehatslot.app.data.doctor.DoctorRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DoctorAppointmentDetailUiState(
    val loading: Boolean = true, val detail: DoctorAppointmentDetailResponse? = null,
    val busy: Boolean = false, val error: String? = null, val message: String? = null,
)

/** Milestone 5: appointment status management (accept/delay/cancel) against the real
 * doctor.ts endpoints - the server is the one enforcing which transitions are legal
 * (e.g. "A consultation that has started cannot be cancelled."). */
class DoctorAppointmentDetailViewModel(private val repository: DoctorRepository, private val appointmentId: Int) : ViewModel() {
    private val _state = MutableStateFlow(DoctorAppointmentDetailUiState())
    val state: StateFlow<DoctorAppointmentDetailUiState> = _state.asStateFlow()

    fun load() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getAppointmentDetail(appointmentId).fold(
                onSuccess = { d -> _state.update { it.copy(loading = false, detail = d) } },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    fun accept() {
        _state.update { it.copy(busy = true, error = null, message = null) }
        viewModelScope.launch {
            repository.acceptAppointment(appointmentId).fold(
                onSuccess = { _state.update { it.copy(busy = false, message = "Accepted.") }; load() },
                onFailure = { e -> _state.update { it.copy(busy = false, error = e.message) } },
            )
        }
    }

    fun delay(minutes: Int, reason: String) {
        _state.update { it.copy(busy = true, error = null, message = null) }
        viewModelScope.launch {
            repository.delayAppointment(appointmentId, minutes, reason).fold(
                onSuccess = { _state.update { it.copy(busy = false, message = "Delay updated.") }; load() },
                onFailure = { e -> _state.update { it.copy(busy = false, error = e.message) } },
            )
        }
    }

    fun cancel(reason: String) {
        _state.update { it.copy(busy = true, error = null, message = null) }
        viewModelScope.launch {
            repository.cancelAppointment(appointmentId, reason).fold(
                onSuccess = { r -> _state.update { it.copy(busy = false, message = "Cancelled. Refund of PKR ${r.refundAmount} requested.") }; load() },
                onFailure = { e -> _state.update { it.copy(busy = false, error = e.message) } },
            )
        }
    }
}

class DoctorAppointmentDetailViewModelFactory(private val repository: DoctorRepository, private val appointmentId: Int) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = DoctorAppointmentDetailViewModel(repository, appointmentId) as T
}
