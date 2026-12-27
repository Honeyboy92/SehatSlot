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

    private var revision = 0

    fun loadHospitalsThenBoard() {
        val request = ++revision
        _state.update { it.copy(loading = true, hospitals = emptyList(), board = null,
            selectedHospitalId = null, error = null, message = null) }
        viewModelScope.launch {
            val result = repository.getHospitals()
            if (request != revision) return@launch
            val hospital = result.getOrNull()?.singleOrNull()
            if (hospital == null) {
                _state.update { it.copy(loading = false, error = result.exceptionOrNull()?.message
                    ?: "No unique hospital assignment. Contact your administrator.") }
                return@launch
            }
            _state.update { it.copy(hospitals = listOf(hospital), selectedHospitalId = hospital.id) }
            loadBoard()
        }
    }

    private fun loadBoard() {
        val id = _state.value.selectedHospitalId ?: return
        val request = ++revision
        _state.update { it.copy(loading = true, board = null, error = null) }
        viewModelScope.launch {
            val result = repository.getBoard(id)
            if (request != revision) return@launch
            val board = result.getOrNull()?.takeIf { it.hospitalId == id }
            _state.update { it.copy(loading = false, board = board,
                error = if (board != null) null else result.exceptionOrNull()?.message
                    ?: "Hospital assignment changed. Refresh the queue.") }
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
