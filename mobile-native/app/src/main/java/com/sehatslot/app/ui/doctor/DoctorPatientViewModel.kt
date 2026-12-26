package com.sehatslot.app.ui.doctor

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.doctor.DoctorRepository
import com.sehatslot.app.data.doctor.PatientLookupResponse
import com.sehatslot.app.data.doctor.RxItemDto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DoctorPatientUiState(
    val searching: Boolean = false,
    val result: PatientLookupResponse? = null,
    val searchError: String? = null,
    val writingRx: Boolean = false,
    val rxSubmitting: Boolean = false,
    val rxError: String? = null,
    val rxSuccessId: Int? = null,
)

/** Milestone 5: patient lookup (doctor.ts's GET /patients/lookup - access is itself audited
 * server-side, "medical_record_viewed") and electronic prescriptions (POST /prescriptions).
 *
 * Amendment-history note: the backend has no prescription edit/update endpoint at all - every
 * prescription is write-once (doctor.ts only ever INSERTs). That already satisfies "original
 * issued prescriptions must never be silently overwritten" trivially. True versioned amendments
 * (a correction explicitly linked to the prescription it replaces, with its own doctor+timestamp)
 * would need a new nullable `amends_prescription_id` column on `prescriptions` - a small, additive,
 * backward-compatible migration - which has NOT been made. This client treats every submission as
 * a new, independent prescription, which is accurate to what the backend can currently express. */
class DoctorPatientViewModel(private val repository: DoctorRepository) : ViewModel() {
    private val _state = MutableStateFlow(DoctorPatientUiState())
    val state: StateFlow<DoctorPatientUiState> = _state.asStateFlow()

    fun search(code: String) {
        if (code.isBlank()) { _state.update { it.copy(searchError = "Enter a Patient ID.") }; return }
        _state.update { it.copy(searching = true, searchError = null, result = null) }
        viewModelScope.launch {
            repository.lookupPatient(code.trim()).fold(
                onSuccess = { r -> _state.update { it.copy(searching = false, result = r) } },
                onFailure = { e -> _state.update { it.copy(searching = false, searchError = e.message) } },
            )
        }
    }

    fun openRxForm() = _state.update { it.copy(writingRx = true, rxError = null, rxSuccessId = null) }
    fun closeRxForm() = _state.update { it.copy(writingRx = false) }

    fun submitPrescription(patientCode: String, appointmentId: Int?, notes: String, items: List<RxItemDto>) {
        if (items.isEmpty()) { _state.update { it.copy(rxError = "Add at least one medicine.") }; return }
        _state.update { it.copy(rxSubmitting = true, rxError = null) }
        viewModelScope.launch {
            repository.createPrescription(patientCode, appointmentId, notes, items).fold(
                onSuccess = { id -> _state.update { it.copy(rxSubmitting = false, writingRx = false, rxSuccessId = id) }; search(patientCode) },
                onFailure = { e -> _state.update { it.copy(rxSubmitting = false, rxError = e.message) } },
            )
        }
    }
}

class DoctorPatientViewModelFactory(private val repository: DoctorRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = DoctorPatientViewModel(repository) as T
}
