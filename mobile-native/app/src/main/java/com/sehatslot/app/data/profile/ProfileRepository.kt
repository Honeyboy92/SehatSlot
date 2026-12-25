package com.sehatslot.app.data.profile

import com.sehatslot.app.data.dto.ApiErrorBody
import kotlinx.serialization.json.Json
import okhttp3.MultipartBody
import retrofit2.Response

class ProfileRepository(private val api: ProfileApi) {

    suspend fun getPatientProfile(): Result<PatientProfileResponse> =
        runCatching { api.getPatientProfile() }.fold(
            onSuccess = { r -> r.body()?.takeIf { r.isSuccessful }?.let { Result.success(it) } ?: Result.failure(Exception(errorMessage(r))) },
            onFailure = { Result.failure(Exception(networkError(it))) },
        )

    suspend fun updatePatientProfile(fullName: String, age: Int): Result<Unit> =
        runCatching { api.updatePatientProfile(part("fullName", fullName), part("age", age.toString()), null) }.fold(
            onSuccess = { r -> if (r.isSuccessful) Result.success(Unit) else Result.failure(Exception(errorMessage(r))) },
            onFailure = { Result.failure(Exception(networkError(it))) },
        )

    suspend fun getDoctorProfile(): Result<DoctorProfileResponse> =
        runCatching { api.getDoctorProfile() }.fold(
            onSuccess = { r -> r.body()?.takeIf { r.isSuccessful }?.let { Result.success(it) } ?: Result.failure(Exception(errorMessage(r))) },
            onFailure = { Result.failure(Exception(networkError(it))) },
        )

    suspend fun updateDoctorProfile(
        fullName: String, specialization: String, qualifications: String, experienceYears: Int,
        bio: String, consultationFee: Int, isSurgeon: Boolean, affiliation: String,
    ): Result<Unit> =
        runCatching {
            api.updateDoctorProfile(
                part("fullName", fullName), part("specialization", specialization), part("qualifications", qualifications),
                part("experienceYears", experienceYears.toString()), part("bio", bio), part("consultationFee", consultationFee.toString()),
                part("isSurgeon", isSurgeon.toString()), part("affiliation", affiliation), null,
            )
        }.fold(
            onSuccess = { r -> if (r.isSuccessful) Result.success(Unit) else Result.failure(Exception(errorMessage(r))) },
            onFailure = { Result.failure(Exception(networkError(it))) },
        )

    private fun part(name: String, value: String) = MultipartBody.Part.createFormData(name, value)

    private val errorJson = Json { ignoreUnknownKeys = true }

    private fun <T> errorMessage(resp: Response<T>): String {
        val raw = resp.errorBody()?.string()
        val parsed = raw?.let { runCatching { errorJson.decodeFromString(ApiErrorBody.serializer(), it) }.getOrNull() }
        return parsed?.error ?: "Something went wrong (HTTP ${resp.code()}). Please try again."
    }

    private fun networkError(t: Throwable): String = "Could not reach SehatSlot. Check your internet connection and try again."
}
