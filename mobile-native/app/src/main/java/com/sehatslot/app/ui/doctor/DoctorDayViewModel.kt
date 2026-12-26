package com.sehatslot.app.ui.doctor

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.doctor.DayAppointmentDto
import com.sehatslot.app.data.doctor.DayStatsDto
import com.sehatslot.app.data.doctor.DoctorRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DoctorDayUiState(
    val loading: Boolean = true,
    val date: String? = null,
    val appointments: List<DayAppointmentDto> = emptyList(),
    val stats: DayStatsDto = DayStatsDto(),
    val busyId: Int? = null,
    val error: String? = null,
    val message: String? = null,
)

/** Milestone 5: "Today" view (doctor.ts's GET /day) - delay/cancel are real status-management
 * actions against the live appointment, not UI-only toggles. */
class DoctorDayViewModel(private val repository: DoctorRepository) : ViewModel() {
    private val _state = MutableStateFlow(DoctorDayUiState())
    val state: StateFlow<DoctorDayUiState> = _state.asStateFlow()

    fun load(date: String? = null) {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getDay(date).fold(
                onSuccess = { r -> _state.update { it.copy(loading = false, date = r.date, appointments = r.appointments, stats = r.stats) } },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    fun delay(appointmentId: Int, minutes: Int, reason: String) {
        _state.update { it.copy(busyId = appointmentId, error = null, message = null) }
        viewModelScope.launch {
            repository.delayAppointment(appointmentId, minutes, reason).fold(
                onSuccess = { _state.update { it.copy(busyId = null, message = "Updated.") }; load(_state.value.date) },
                onFailure = { e -> _state.update { it.copy(busyId = null, error = e.message) } },
            )
        }
    }

    fun cancel(appointmentId: Int, reason: String) {
        _state.update { it.copy(busyId = appointmentId, error = null, message = null) }
        viewModelScope.launch {
            repository.cancelAppointment(appointmentId, reason).fold(
                onSuccess = { r -> _state.update { it.copy(busyId = null, message = "Cancelled. Refund of PKR ${r.refundAmount} requested.") }; load(_state.value.date) },
                onFailure = { e -> _state.update { it.copy(busyId = null, error = e.message) } },
            )
        }
    }
}

class DoctorDayViewModelFactory(private val repository: DoctorRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = DoctorDayViewModel(repository) as T
}
