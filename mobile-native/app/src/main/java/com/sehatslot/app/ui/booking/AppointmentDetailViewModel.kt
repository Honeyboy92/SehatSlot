package com.sehatslot.app.ui.booking

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.booking.AppointmentDetailResponse
import com.sehatslot.app.data.booking.BookingRepository
import com.sehatslot.app.data.booking.TokenDto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AppointmentDetailUiState(
    val loading: Boolean = true,
    val detail: AppointmentDetailResponse? = null,
    val token: TokenDto? = null,
    val cancelling: Boolean = false,
    val error: String? = null,
    val message: String? = null,
)

/** Covers requirement #7 (QR token is loaded here only once the appointment is actually confirmed
 * - GET /appointments/:id/token 404s otherwise, which this screen treats as "not issued yet", not
 * an error) and #9 (status + history detail + cancel). */
class AppointmentDetailViewModel(private val repository: BookingRepository, private val appointmentId: Int) : ViewModel() {
    private val _state = MutableStateFlow(AppointmentDetailUiState())
    val state: StateFlow<AppointmentDetailUiState> = _state.asStateFlow()

    fun load() {
        _state.update { it.copy(loading = true, error = null, token = null, detail = null) }
        viewModelScope.launch {
            repository.getAppointment(appointmentId).fold(
                onSuccess = { detail ->
                    _state.update { it.copy(loading = false, detail = detail) }
                    if (detail.appointment.status == "confirmed") loadToken()
                },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    private fun loadToken() {
        viewModelScope.launch {
            repository.getToken(appointmentId).onSuccess { t ->
                _state.update { if (it.detail?.appointment?.status == "confirmed" && t.appointmentId == appointmentId) it.copy(token = t) else it }
            }.onFailure { _state.update { it.copy(error = "Could not refresh token. Check your connection.") } }
        }
    }

    fun cancel(reason: String) {
        _state.update { it.copy(cancelling = true, error = null) }
        viewModelScope.launch {
            repository.cancelAppointment(appointmentId, reason).fold(
                onSuccess = { r ->
                    _state.update { it.copy(cancelling = false, message = if (r.refundAmount > 0) "Cancelled. Refund of PKR ${r.refundAmount} requested." else "Cancelled.") }
                    load()
                },
                onFailure = { e -> _state.update { it.copy(cancelling = false, error = e.message) } },
            )
        }
    }
}

class AppointmentDetailViewModelFactory(private val repository: BookingRepository, private val appointmentId: Int) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = AppointmentDetailViewModel(repository, appointmentId) as T
}
