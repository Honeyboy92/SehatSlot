package com.sehatslot.app.ui.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.sehatslot.app.data.AuthRepository
import com.sehatslot.app.data.RegisterOutcome
import com.sehatslot.app.data.SessionState
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class AuthUiState(
    val loading: Boolean = false,
    val error: String? = null,
    /** Set right after a successful register() call that needs an email code before login completes. */
    val pendingVerificationEmail: String? = null,
    /** Set after a doctor registration: the account exists but is not logged in until founder verification. */
    val doctorRegistrationNotice: String? = null,
)

class AuthViewModel(private val repo: AuthRepository) : ViewModel() {

    val session: StateFlow<SessionState> = repo.session

    private val _ui = MutableStateFlow(AuthUiState())
    val ui: StateFlow<AuthUiState> = _ui.asStateFlow()

    fun restoreSession() = viewModelScope.launch { repo.restoreSession() }

    fun login(email: String, password: String) {
        val validation = validateLogin(email, password)
        if (validation != null) { _ui.value = _ui.value.copy(error = validation); return }
        _ui.value = _ui.value.copy(loading = true, error = null)
        viewModelScope.launch {
            val r = repo.login(email, password)
            _ui.value = _ui.value.copy(loading = false, error = r.exceptionOrNull()?.message)
        }
    }

    fun registerPatient(fullName: String, email: String, password: String, age: String) {
        val validation = validateRegisterCommon(fullName, email, password) ?: validateAge(age)
        if (validation != null) { _ui.value = _ui.value.copy(error = validation); return }
        _ui.value = _ui.value.copy(loading = true, error = null)
        viewModelScope.launch {
            val r = repo.registerPatient(fullName.trim(), email, password, age.trim().toInt())
            applyRegisterOutcome(r)
        }
    }

    fun registerDoctor(fullName: String, email: String, password: String, specialization: String, qualifications: String, affiliation: String, experienceYears: String) {
        val validation = validateRegisterCommon(fullName, email, password)
            ?: (if (specialization.isBlank() || qualifications.isBlank() || affiliation.isBlank()) "Please fill in all doctor details" else null)
            ?: (experienceYears.trim().toIntOrNull()?.let { if (it < 0 || it > 70) "Experience must be between 0 and 70 years" else null } ?: "Enter a valid number of years")
        if (validation != null) { _ui.value = _ui.value.copy(error = validation); return }
        _ui.value = _ui.value.copy(loading = true, error = null)
        viewModelScope.launch {
            val r = repo.registerDoctor(fullName.trim(), email, password, specialization.trim(), qualifications.trim(), affiliation.trim(), experienceYears.trim().toInt())
            applyRegisterOutcome(r)
        }
    }

    fun verifyCode(email: String, code: String) {
        if (code.trim().length != 6) { _ui.value = _ui.value.copy(error = "Enter the 6-digit code from your email"); return }
        _ui.value = _ui.value.copy(loading = true, error = null)
        viewModelScope.launch {
            val r = repo.verifyCode(email, code)
            _ui.value = _ui.value.copy(
                loading = false,
                error = r.exceptionOrNull()?.message,
                pendingVerificationEmail = if (r.isSuccess) null else _ui.value.pendingVerificationEmail,
            )
        }
    }

    fun logout() = viewModelScope.launch { repo.logout() }

    fun clearError() { _ui.value = _ui.value.copy(error = null) }

    fun dismissDoctorNotice() { _ui.value = _ui.value.copy(doctorRegistrationNotice = null) }

    private fun applyRegisterOutcome(r: Result<RegisterOutcome>) {
        r.fold(
            onSuccess = { outcome ->
                _ui.value = when (outcome) {
                    is RegisterOutcome.LoggedIn -> _ui.value.copy(loading = false, error = null, pendingVerificationEmail = null, doctorRegistrationNotice = null)
                    is RegisterOutcome.VerificationRequired -> _ui.value.copy(loading = false, error = null, pendingVerificationEmail = outcome.email)
                    is RegisterOutcome.DoctorPendingVerification -> _ui.value.copy(loading = false, error = null, doctorRegistrationNotice = "${outcome.message} Your Doctor ID is ${outcome.doctorCode}.")
                }
            },
            onFailure = { _ui.value = _ui.value.copy(loading = false, error = it.message) },
        )
    }

    private fun validateLogin(email: String, password: String): String? = when {
        !isValidEmail(email) -> "Enter a valid email address"
        password.isBlank() -> "Enter your password"
        else -> null
    }

    private fun validateRegisterCommon(fullName: String, email: String, password: String): String? = when {
        fullName.trim().length < 2 -> "Enter your full name"
        !isValidEmail(email) -> "Enter a valid email address"
        password.length < 8 -> "Password must be at least 8 characters"
        else -> null
    }

    private fun validateAge(age: String): String? {
        val n = age.trim().toIntOrNull() ?: return "Enter a valid age"
        return if (n < 0 || n > 130) "Enter a valid age" else null
    }

    private fun isValidEmail(email: String) = android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches()
}
