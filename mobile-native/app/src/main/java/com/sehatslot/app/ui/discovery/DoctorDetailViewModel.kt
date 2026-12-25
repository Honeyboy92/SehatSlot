package com.sehatslot.app.ui.discovery

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.discovery.DayAvailabilityResponse
import com.sehatslot.app.data.discovery.DiscoveryRepository
import com.sehatslot.app.data.discovery.DoctorDayDto
import com.sehatslot.app.data.discovery.DoctorSummaryDto
import com.sehatslot.app.data.discovery.HospitalRefDto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DoctorDetailUiState(
    val loading: Boolean = true,
    val doctor: DoctorSummaryDto? = null,
    val selectedHospital: HospitalRefDto? = null,
    val days: List<DoctorDayDto> = emptyList(),
    val selectedDate: String? = null,
    val availability: DayAvailabilityResponse? = null,
    val loadingAvailability: Boolean = false,
    val error: String? = null,
)

class DoctorDetailViewModel(private val repository: DiscoveryRepository, private val doctorId: Int) : ViewModel() {
    private val _state = MutableStateFlow(DoctorDetailUiState())
    val state: StateFlow<DoctorDetailUiState> = _state.asStateFlow()

    fun load() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getDoctor(doctorId).fold(
                onSuccess = { doctor ->
                    val firstHospital = doctor.hospitals.firstOrNull()
                    _state.update { it.copy(loading = false, doctor = doctor, selectedHospital = firstHospital) }
                    firstHospital?.let { selectHospital(it) }
                },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    fun selectHospital(hospital: HospitalRefDto) {
        _state.update { it.copy(selectedHospital = hospital, days = emptyList(), selectedDate = null, availability = null) }
        viewModelScope.launch {
            repository.getDoctorDays(doctorId, hospital.id).onSuccess { days ->
                _state.update { it.copy(days = days) }
                days.firstOrNull { it.available > 0 }?.let { selectDate(it.date) }
            }
        }
    }

    fun selectDate(date: String) {
        val hospitalId = _state.value.selectedHospital?.id ?: return
        _state.update { it.copy(selectedDate = date, loadingAvailability = true) }
        viewModelScope.launch {
            repository.getDoctorAvailability(doctorId, hospitalId, date).fold(
                onSuccess = { day -> _state.update { it.copy(loadingAvailability = false, availability = day) } },
                onFailure = { e -> _state.update { it.copy(loadingAvailability = false, error = e.message) } },
            )
        }
    }
}

class DoctorDetailViewModelFactory(private val repository: DiscoveryRepository, private val doctorId: Int) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = DoctorDetailViewModel(repository, doctorId) as T
}
