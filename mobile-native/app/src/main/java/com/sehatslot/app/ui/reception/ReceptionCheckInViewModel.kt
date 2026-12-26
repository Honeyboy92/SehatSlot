package com.sehatslot.app.ui.reception

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.reception.LookupTokenDto
import com.sehatslot.app.data.reception.ReceptionRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ReceptionCheckInUiState(
    val looking: Boolean = false,
    val result: LookupTokenDto? = null,
    val error: String? = null,
    val checkingIn: Boolean = false,
    val checkedInAppointmentId: Int? = null,
    val checkInMessage: String? = null,
)

/** Milestone 6: QR scan / manual token verification + check-in (reception.ts's GET /lookup and
 * POST /check-in). The server - not this client - decides whether a code is valid, already used,
 * expired, or belongs to a hospital this account isn't assigned to; those come back as real 404/403
 * errors and are shown as-is, never guessed here. */
class ReceptionCheckInViewModel(private val repository: ReceptionRepository) : ViewModel() {
    private val _state = MutableStateFlow(ReceptionCheckInUiState())
    val state: StateFlow<ReceptionCheckInUiState> = _state.asStateFlow()

    /** Accepts either a bare verification code or the full "SEHATSLOT:<code>" QR payload. */
    fun lookup(raw: String) {
        val code = raw.trim().removePrefix("SEHATSLOT:").trim()
        if (code.length < 5) {
            _state.update { it.copy(error = "That doesn't look like a valid SehatSlot code.", result = null) }
            return
        }
        _state.update { it.copy(looking = true, error = null, result = null, checkedInAppointmentId = null, checkInMessage = null) }
        viewModelScope.launch {
            repository.lookup(code).fold(
                onSuccess = { r -> _state.update { it.copy(looking = false, result = r) } },
                onFailure = { e -> _state.update { it.copy(looking = false, error = e.message) } },
            )
        }
    }

    fun confirmCheckIn(method: String) {
        val r = _state.value.result ?: return
        _state.update { it.copy(checkingIn = true, error = null) }
        viewModelScope.launch {
            repository.checkIn(code = r.verificationCode, appointmentId = null, method = method).fold(
                onSuccess = { id -> _state.update { it.copy(checkingIn = false, checkedInAppointmentId = id, checkInMessage = "Checked in.") } },
                onFailure = { e -> _state.update { it.copy(checkingIn = false, error = e.message) } },
            )
        }
    }

    fun reset() {
        _state.update { ReceptionCheckInUiState() }
    }
}

class ReceptionCheckInViewModelFactory(private val repository: ReceptionRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = ReceptionCheckInViewModel(repository) as T
}
