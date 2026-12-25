package com.sehatslot.app.ui.booking

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.booking.AppointmentDto
import com.sehatslot.app.data.booking.BookingRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AppointmentListUiState(val loading: Boolean = true, val appointments: List<AppointmentDto> = emptyList(), val error: String? = null)

/** Covers requirement #9 (status + booking history). */
class AppointmentListViewModel(private val repository: BookingRepository) : ViewModel() {
    private val _state = MutableStateFlow(AppointmentListUiState())
    val state: StateFlow<AppointmentListUiState> = _state.asStateFlow()

    fun load() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getAppointments().fold(
                onSuccess = { list -> _state.update { it.copy(loading = false, appointments = list) } },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }
}

class AppointmentListViewModelFactory(private val repository: BookingRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = AppointmentListViewModel(repository) as T
}
