package com.sehatslot.app.ui.booking

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.booking.BookingRepository
import com.sehatslot.app.data.booking.CreateAppointmentResponse
import com.sehatslot.app.data.discovery.DiscoveryRepository
import com.sehatslot.app.data.discovery.DoctorSummaryDto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class BookingConfirmUiState(
    val loading: Boolean = true,
    val doctor: DoctorSummaryDto? = null,
    val fee: Int? = null,
    val reserving: Boolean = false,
    val reserved: CreateAppointmentResponse? = null,
    val error: String? = null,
)

/** Covers requirements #1-#2 (select -> confirm) and the first half of #3/#4 (the actual atomic
 * reservation call and surfacing a slot-taken/expired conflict honestly instead of retrying
 * silently - the backend, not this ViewModel, is what prevents the double booking). */
class BookingConfirmViewModel(
    private val discoveryRepository: DiscoveryRepository,
    private val bookingRepository: BookingRepository,
    private val doctorId: Int,
    private val hospitalId: Int,
    private val date: String,
    private val time: String,
) : ViewModel() {
    private val _state = MutableStateFlow(BookingConfirmUiState())
    val state: StateFlow<BookingConfirmUiState> = _state.asStateFlow()

    fun load() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            discoveryRepository.getDoctor(doctorId).fold(
                onSuccess = { d ->
                    val fee = d.hospitals.firstOrNull { it.id == hospitalId }?.fee ?: d.consultationFee
                    _state.update { it.copy(loading = false, doctor = d, fee = fee) }
                },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    fun confirmAndReserve() {
        _state.update { it.copy(reserving = true, error = null) }
        viewModelScope.launch {
            bookingRepository.createAppointment(doctorId, hospitalId, date, time).fold(
                onSuccess = { resp -> _state.update { it.copy(reserving = false, reserved = resp) } },
                // A 409 here is exactly the "two patients, same slot" / "already booked" case -
                // the server already rejected it atomically; we just show its message.
                onFailure = { e -> _state.update { it.copy(reserving = false, error = e.message) } },
            )
        }
    }
}

class BookingConfirmViewModelFactory(
    private val discoveryRepository: DiscoveryRepository,
    private val bookingRepository: BookingRepository,
    private val doctorId: Int,
    private val hospitalId: Int,
    private val date: String,
    private val time: String,
) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T =
        BookingConfirmViewModel(discoveryRepository, bookingRepository, doctorId, hospitalId, date, time) as T
}
