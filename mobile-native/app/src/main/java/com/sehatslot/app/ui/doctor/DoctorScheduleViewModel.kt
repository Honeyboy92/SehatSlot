package com.sehatslot.app.ui.doctor

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.doctor.CreateExceptionRequest
import com.sehatslot.app.data.doctor.CreateScheduleRequest
import com.sehatslot.app.data.doctor.DoctorHospitalDto
import com.sehatslot.app.data.doctor.DoctorRepository
import com.sehatslot.app.data.doctor.ExceptionDto
import com.sehatslot.app.data.doctor.ScheduleDto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DoctorScheduleUiState(
    val loading: Boolean = true,
    val myHospitals: List<DoctorHospitalDto> = emptyList(),
    val allHospitals: List<DoctorHospitalDto> = emptyList(),
    val schedules: List<ScheduleDto> = emptyList(),
    val exceptions: List<ExceptionDto> = emptyList(),
    val saving: Boolean = false,
    val error: String? = null,
    val message: String? = null,
)

/** Milestone 5: availability management - real weekly schedules and time-off (doctor.ts's
 * /hospitals, /schedules, /exceptions). All conflict/validation messages (overlapping hours,
 * locked schedules with upcoming bookings, blocking a slot that already has patients) are the
 * server's own - this ViewModel does not try to pre-validate any of that client-side. */
class DoctorScheduleViewModel(private val repository: DoctorRepository) : ViewModel() {
    private val _state = MutableStateFlow(DoctorScheduleUiState())
    val state: StateFlow<DoctorScheduleUiState> = _state.asStateFlow()

    fun load() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            val hospitals = repository.getHospitals()
            val schedules = repository.getSchedules()
            val exceptions = repository.getExceptions()
            if (hospitals.isFailure || schedules.isFailure || exceptions.isFailure) {
                _state.update { it.copy(loading = false, error = hospitals.exceptionOrNull()?.message ?: schedules.exceptionOrNull()?.message ?: exceptions.exceptionOrNull()?.message) }
                return@launch
            }
            _state.update {
                it.copy(
                    loading = false,
                    myHospitals = hospitals.getOrNull()?.mine ?: emptyList(),
                    allHospitals = hospitals.getOrNull()?.all ?: emptyList(),
                    schedules = schedules.getOrNull() ?: emptyList(),
                    exceptions = exceptions.getOrNull() ?: emptyList(),
                )
            }
        }
    }

    fun linkHospital(hospitalId: Int) {
        _state.update { it.copy(saving = true, error = null) }
        viewModelScope.launch {
            repository.linkHospital(hospitalId).fold(
                onSuccess = { _state.update { it.copy(saving = false, message = "Hospital linked.") }; load() },
                onFailure = { e -> _state.update { it.copy(saving = false, error = e.message) } },
            )
        }
    }

    fun createSchedule(req: CreateScheduleRequest) {
        _state.update { it.copy(saving = true, error = null) }
        viewModelScope.launch {
            repository.createSchedule(req).fold(
                onSuccess = { _state.update { it.copy(saving = false, message = "Schedule added.") }; load() },
                onFailure = { e -> _state.update { it.copy(saving = false, error = e.message) } },
            )
        }
    }

    fun deleteSchedule(id: Int) {
        _state.update { it.copy(saving = true, error = null) }
        viewModelScope.launch {
            repository.deleteSchedule(id).fold(
                onSuccess = { _state.update { it.copy(saving = false, message = "Schedule removed.") }; load() },
                onFailure = { e -> _state.update { it.copy(saving = false, error = e.message) } },
            )
        }
    }

    fun createException(req: CreateExceptionRequest) {
        _state.update { it.copy(saving = true, error = null) }
        viewModelScope.launch {
            repository.createException(req).fold(
                onSuccess = { _state.update { it.copy(saving = false, message = "Time off added.") }; load() },
                onFailure = { e -> _state.update { it.copy(saving = false, error = e.message) } },
            )
        }
    }

    fun deleteException(id: Int) {
        _state.update { it.copy(saving = true, error = null) }
        viewModelScope.launch {
            repository.deleteException(id).fold(
                onSuccess = { _state.update { it.copy(saving = false, message = "Removed.") }; load() },
                onFailure = { e -> _state.update { it.copy(saving = false, error = e.message) } },
            )
        }
    }
}

class DoctorScheduleViewModelFactory(private val repository: DoctorRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = DoctorScheduleViewModel(repository) as T
}
