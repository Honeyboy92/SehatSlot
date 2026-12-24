package com.sehatslot.app.data

import com.sehatslot.app.data.dto.ApiErrorBody
import com.sehatslot.app.data.dto.LoginRequest
import com.sehatslot.app.data.dto.UserDto
import com.sehatslot.app.data.dto.VerifyRequest
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody
import retrofit2.Response

sealed interface SessionState {
    object Unknown : SessionState
    object LoggedOut : SessionState
    data class LoggedIn(val user: UserDto) : SessionState
}

/** Result of a registration call - three shapes, confirmed against the real backend (see RegisterResponse). */
sealed interface RegisterOutcome {
    data class LoggedIn(val user: UserDto) : RegisterOutcome
    data class VerificationRequired(val email: String) : RegisterOutcome
    /** Doctor signup: never auto-logged-in, pending founder verification - no cookie is set for this outcome. */
    data class DoctorPendingVerification(val doctorCode: String, val message: String) : RegisterOutcome
}

class AuthRepository(private val api: AuthApi, private val cookieStore: SessionCookieStore) {

    private val _session = MutableStateFlow<SessionState>(SessionState.Unknown)
    val session: StateFlow<SessionState> = _session.asStateFlow()

    /** Call once at app launch: restores the session from the persisted cookie by asking the backend who we are. */
    suspend fun restoreSession() {
        val r = runCatching { api.me() }.getOrNull()
        val user = r?.takeIf { it.isSuccessful }?.body()?.user
        _session.value = if (user != null) SessionState.LoggedIn(user) else SessionState.LoggedOut
    }

    suspend fun login(email: String, password: String): Result<UserDto> {
        val r = runCatching { api.login(LoginRequest(email.trim(), password)) }
        return r.fold(
            onSuccess = { resp ->
                val user = resp.body()?.user
                if (resp.isSuccessful && user != null) {
                    _session.value = SessionState.LoggedIn(user)
                    Result.success(user)
                } else {
                    Result.failure(Exception(errorMessage(resp)))
                }
            },
            onFailure = { Result.failure(Exception(networkErrorMessage(it))) },
        )
    }

    suspend fun registerPatient(fullName: String, email: String, password: String, age: Int): Result<RegisterOutcome> {
        val r = runCatching {
            api.registerPatient(
                part("fullName", fullName), part("email", email), part("password", password), part("age", age.toString()), profilePicture = null,
            )
        }
        return mapRegister(r)
    }

    suspend fun registerDoctor(
        fullName: String, email: String, password: String, specialization: String, qualifications: String, affiliation: String, experienceYears: Int,
    ): Result<RegisterOutcome> {
        val r = runCatching {
            api.registerDoctor(
                part("fullName", fullName), part("email", email), part("password", password),
                part("specialization", specialization), part("qualifications", qualifications), part("affiliation", affiliation),
                part("experienceYears", experienceYears.toString()), profilePicture = null,
            )
        }
        return mapRegister(r)
    }

    suspend fun verifyCode(email: String, code: String): Result<UserDto> {
        val r = runCatching { api.verify(VerifyRequest(email.trim(), code.trim())) }
        return r.fold(
            onSuccess = { resp ->
                val user = resp.body()?.user
                if (resp.isSuccessful && user != null) {
                    _session.value = SessionState.LoggedIn(user)
                    Result.success(user)
                } else Result.failure(Exception(errorMessage(resp)))
            },
            onFailure = { Result.failure(Exception(networkErrorMessage(it))) },
        )
    }

    /**
     * NOTE (verified against the live backend, see Phase 2 report): `/auth/logout` only clears the
     * cookie on the server's response - it does not revoke the underlying JWT, which is stateless
     * and stays valid for up to 7 days. This client clears its own stored cookie so this device
     * stops sending it, but a copy of the raw token captured before logout would still be accepted
     * by the API until it naturally expires. That is a backend-side gap (no revocation list), not
     * something this Android client can fix, and is reported rather than silently patched around.
     */
    suspend fun logout() {
        runCatching { api.logout() }
        cookieStore.clear()
        _session.value = SessionState.LoggedOut
    }

    /** Called by screens/view-models when any API call comes back 401 mid-session (expired/revoked token). */
    fun onUnauthorized() {
        cookieStore.clear()
        _session.value = SessionState.LoggedOut
    }

    private fun mapRegister(r: Result<Response<com.sehatslot.app.data.dto.RegisterResponse>>): Result<RegisterOutcome> = r.fold(
        onSuccess = { resp ->
            val body = resp.body()
            when {
                !resp.isSuccessful || body == null -> Result.failure(Exception(errorMessage(resp)))
                body.user != null -> {
                    _session.value = SessionState.LoggedIn(body.user)
                    Result.success(RegisterOutcome.LoggedIn(body.user))
                }
                body.verificationRequired == true && body.email != null -> Result.success(RegisterOutcome.VerificationRequired(body.email))
                body.doctorCode != null -> Result.success(RegisterOutcome.DoctorPendingVerification(body.doctorCode, body.message ?: "Registration received."))
                else -> Result.failure(Exception("Unexpected response from server"))
            }
        },
        onFailure = { Result.failure(Exception(networkErrorMessage(it))) },
    )

    private fun part(name: String, value: String) = MultipartBody.Part.createFormData(name, value)

    private val errorJson = Json { ignoreUnknownKeys = true }

    private fun <T> errorMessage(resp: Response<T>): String {
        val raw = resp.errorBody()?.string()
        val parsed = raw?.let { runCatching { errorJson.decodeFromString(ApiErrorBody.serializer(), it) }.getOrNull() }
        if (resp.code() == 401) onUnauthorized()
        return parsed?.error ?: "Something went wrong (HTTP ${resp.code()}). Please try again."
    }

    private fun networkErrorMessage(t: Throwable): String =
        "Could not reach SehatSlot. Check your internet connection and try again."
}
