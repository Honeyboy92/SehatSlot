package com.sehatslot.app.ui.reception

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.reception.ReceptionHospitalDto
import com.sehatslot.app.data.reception.ReceptionRepository
import com.sehatslot.app.data.reception.WalkInDoctorDto
import com.sehatslot.app.data.reception.WalkInTicketDto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ReceptionWalkInUiState(
    val loading: Boolean = true,
    val hospitals: List<ReceptionHospitalDto> = emptyList(),
    val selectedHospitalId: Int? = null,
    val doctors: List<WalkInDoctorDto> = emptyList(),
    val submitting: Boolean = false,
    val error: String? = null,
    val ticket: WalkInTicketDto? = null,
)

/** Milestone 6: walk-in registration (reception.ts's GET /doctors for today's free slots at this
 * hospital, POST /walk-ins to book). The slot/capacity math (whether a doctor truly has room right
 * now) is entirely the server's - this screen only shows what it returns. */
class ReceptionWalkInViewModel(private val repository: ReceptionRepository) : ViewModel() {
    private val _state = MutableStateFlow(ReceptionWalkInUiState())
    val state: StateFlow<ReceptionWalkInUiState> = _state.asStateFlow()

    fun loadHospitalsThenDoctors() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getHospitals().fold(
                onSuccess = { hospitals ->
                    val selected = _state.value.selectedHospitalId ?: hospitals.firstOrNull()?.id
                    _state.update { it.copy(hospitals = hospitals, selectedHospitalId = selected) }
                    loadDoctors()
                },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    fun selectHospital(hospitalId: Int) {
        _state.update { it.copy(selectedHospitalId = hospitalId) }
        loadDoctors()
    }

    fun loadDoctors() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getWalkInDoctors(_state.value.selectedHospitalId).fold(
                onSuccess = { r -> _state.update { it.copy(loading = false, doctors = r.doctors, selectedHospitalId = r.hospitalId) } },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    fun registerWalkIn(doctorId: Int, time: String?, fullName: String, phone: String, age: Int?, gender: String?, cashCollected: Int?) {
        val hospitalId = _state.value.selectedHospitalId ?: return
        _state.update { it.copy(submitting = true, error = null, ticket = null) }
        viewModelScope.launch {
            repository.createWalkIn(hospitalId, doctorId, time, fullName, phone, age, gender, cashCollected).fold(
                onSuccess = { t -> _state.update { it.copy(submitting = false, ticket = t) }; loadDoctors() },
                onFailure = { e -> _state.update { it.copy(submitting = false, error = e.message) } },
            )
        }
    }

    fun dismissTicket() = _state.update { it.copy(ticket = null) }
}

class ReceptionWalkInViewModelFactory(private val repository: ReceptionRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = ReceptionWalkInViewModel(repository) as T
}
