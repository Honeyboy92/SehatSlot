package com.sehatslot.app.ui.doctor

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.doctor.DoctorAppointmentDto
import com.sehatslot.app.data.doctor.DoctorRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DoctorAppointmentsUiState(val loading: Boolean = true, val scope: String = "upcoming", val appointments: List<DoctorAppointmentDto> = emptyList(), val error: String? = null)

class DoctorAppointmentsViewModel(private val repository: DoctorRepository) : ViewModel() {
    private val _state = MutableStateFlow(DoctorAppointmentsUiState())
    val state: StateFlow<DoctorAppointmentsUiState> = _state.asStateFlow()

    fun setScope(scope: String) { _state.update { it.copy(scope = scope) }; load() }

    fun load() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getAppointments(_state.value.scope).fold(
                onSuccess = { list -> _state.update { it.copy(loading = false, appointments = list) } },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }
}

class DoctorAppointmentsViewModelFactory(private val repository: DoctorRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = DoctorAppointmentsViewModel(repository) as T
}
