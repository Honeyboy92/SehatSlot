package com.sehatslot.app.ui.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.profile.DoctorProfileDto
import com.sehatslot.app.data.profile.PatientProfileDto
import com.sehatslot.app.data.profile.PatientSubscriptionDto
import com.sehatslot.app.data.profile.ProfileRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** One screen state, shared by the patient and doctor profile screens - only one of the two
 * profile DTOs is ever populated for a given logged-in role. */
data class ProfileUiState(
    val loading: Boolean = true,
    val saving: Boolean = false,
    val patient: PatientProfileDto? = null,
    val subscription: PatientSubscriptionDto? = null,
    val doctor: DoctorProfileDto? = null,
    val editMode: Boolean = false,
    val error: String? = null,
    val savedMessage: String? = null,
)

class ProfileViewModel(private val repository: ProfileRepository) : ViewModel() {

    private val _state = MutableStateFlow(ProfileUiState())
    val state: StateFlow<ProfileUiState> = _state.asStateFlow()

    fun loadPatientProfile() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getPatientProfile().fold(
                onSuccess = { resp -> _state.update { it.copy(loading = false, patient = resp.profile, subscription = resp.subscription) } },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    fun loadDoctorProfile() {
        _state.update { it.copy(loading = true, error = null) }
        viewModelScope.launch {
            repository.getDoctorProfile().fold(
                onSuccess = { resp -> _state.update { it.copy(loading = false, doctor = resp.profile) } },
                onFailure = { e -> _state.update { it.copy(loading = false, error = e.message) } },
            )
        }
    }

    fun setEditMode(enabled: Boolean) {
        _state.update { it.copy(editMode = enabled, error = null, savedMessage = null) }
    }

    fun saveDoctorProfile(
        fullName: String, specialization: String, qualifications: String, experienceYears: Int,
        bio: String, consultationFee: Int, isSurgeon: Boolean, affiliation: String,
    ) {
        if (fullName.isBlank() || specialization.isBlank() || qualifications.isBlank()) {
            _state.update { it.copy(error = "Full name, specialization and qualifications can't be empty.") }
            return
        }
        if (experienceYears < 0 || experienceYears > 70) {
            _state.update { it.copy(error = "Enter a realistic number of years of experience.") }
            return
        }
        if (consultationFee < 0) {
            _state.update { it.copy(error = "Consultation fee can't be negative.") }
            return
        }
        _state.update { it.copy(saving = true, error = null) }
        viewModelScope.launch {
            repository.updateDoctorProfile(fullName, specialization, qualifications, experienceYears, bio, consultationFee, isSurgeon, affiliation).fold(
                onSuccess = {
                    _state.update { it.copy(saving = false, editMode = false, savedMessage = "Profile updated.") }
                    loadDoctorProfile()
                },
                onFailure = { e -> _state.update { it.copy(saving = false, error = e.message) } },
            )
        }
    }

    fun savePatientProfile(fullName: String, age: Int) {
        if (fullName.isBlank()) {
            _state.update { it.copy(error = "Full name can't be empty.") }
            return
        }
        if (age < 0 || age > 120) {
            _state.update { it.copy(error = "Enter a realistic age.") }
            return
        }
        _state.update { it.copy(saving = true, error = null) }
        viewModelScope.launch {
            repository.updatePatientProfile(fullName, age).fold(
                onSuccess = {
                    _state.update { it.copy(saving = false, editMode = false, savedMessage = "Profile updated.") }
                    loadPatientProfile()
                },
                onFailure = { e -> _state.update { it.copy(saving = false, error = e.message) } },
            )
        }
    }
}

class ProfileViewModelFactory(private val repository: ProfileRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T = ProfileViewModel(repository) as T
}
