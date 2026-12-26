package com.sehatslot.app.ui.reception

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.reception.BoardResponse
import com.sehatslot.app.data.reception.ReceptionHospitalDto
import com.sehatslot.app.data.reception.ReceptionRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ReceptionBoardUiState(
    val loading: Boolean = true,
    val hospitals: List<ReceptionHospitalDto> = emptyList(),
    val selectedHospitalId: Int? = null,
    val board: BoardResponse? = null,
    val busyAppointmentId: Int? = null,
    val error: String? = null,
    val message: String? = null,
)

/** Milestone 6: the desk's live board - every doctor's queue at the assigned hospital, derived
 * fresh on each load from reception.ts's GET /board (no client-side queue simulation; waiting
 * counts, "now serving" and estimated waits are all the server's own numbers). Skip/recall call
 * the same consultAction the doctor's own queue tools use, scoped to hospitals this account is
 * assigned to - the desk can never reorder or take over a confirmed appointment outside that. */
class ReceptionBoardViewModel(private val repository: ReceptionRepository) : ViewModel() {
    private val _state = MutableStateFlow(ReceptionBoardUiState())
    val state: StateFlow<ReceptionBoardUiState> = _state.asStateFlow()

    fun loadHospitalsThenBoard() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getHospitals().fold(
                onSuccess = { hospitals ->
                    val selected = _state.value.selectedHospitalId ?: hospitals.firstOrNull()?.id
                    _state.update { it.copy(hospitals = hospitals, selectedHospitalId = selected) }
                    loadBoard()
                },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    fun selectHospital(hospitalId: Int) {
        _state.update { it.copy(selectedHospitalId = hospitalId) }
        loadBoard()
    }

    fun loadBoard() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getBoard(_state.value.selectedHospitalId).fold(
                onSuccess = { b -> _state.update { it.copy(loading = false, board = b, selectedHospitalId = b.hospitalId) } },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    fun skip(appointmentId: Int, reason: String) {
        _state.update { it.copy(busyAppointmentId = appointmentId, error = null, message = null) }
        viewModelScope.launch {
            repository.skip(appointmentId, reason).fold(
                onSuccess = { _state.update { it.copy(busyAppointmentId = null, message = "Marked as skipped.") } ; loadBoard() },
                onFailure = { e -> _state.update { it.copy(busyAppointmentId = null, error = e.message) } },
            )
        }
    }

    fun recall(appointmentId: Int) {
        _state.update { it.copy(busyAppointmentId = appointmentId, error = null, message = null) }
        viewModelScope.launch {
            repository.recall(appointmentId).fold(
                onSuccess = { _state.update { it.copy(busyAppointmentId = null, message = "Recalled to the queue.") } ; loadBoard() },
                onFailure = { e -> _state.update { it.copy(busyAppointmentId = null, error = e.message) } },
            )
        }
    }
}

class ReceptionBoardViewModelFactory(private val repository: ReceptionRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = ReceptionBoardViewModel(repository) as T
}
