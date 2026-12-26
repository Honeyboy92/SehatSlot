package com.sehatslot.app.data.reception

import com.sehatslot.app.data.dto.ApiErrorBody
import kotlinx.serialization.json.Json
import okhttp3.MultipartBody
import retrofit2.Response

class ReceptionRepository(private val api: ReceptionApi) {

    suspend fun getHospitals(): Result<List<ReceptionHospitalDto>> = call { api.getHospitals() }.map { it.hospitals }
    suspend fun getBoard(hospitalId: Int?): Result<BoardResponse> = call { api.getBoard(hospitalId) }
    suspend fun lookup(code: String): Result<LookupTokenDto> = call { api.lookup(code) }.map { it.token }

    suspend fun checkIn(code: String?, appointmentId: Int?, method: String): Result<Int> =
        call { api.checkIn(CheckInRequest(code, appointmentId, method)) }.map { it.appointmentId }

    suspend fun skip(appointmentId: Int, reason: String): Result<Unit> = call { api.queueAction(appointmentId, "skip", QueueActionRequest(reason)) }.map { }
    suspend fun recall(appointmentId: Int): Result<Unit> = call { api.queueAction(appointmentId, "recall", QueueActionRequest(null)) }.map { }

    suspend fun getWalkInDoctors(hospitalId: Int?): Result<WalkInDoctorsResponse> = call { api.getWalkInDoctors(hospitalId) }

    suspend fun createWalkIn(
        hospitalId: Int, doctorId: Int, time: String?, fullName: String, phone: String,
        age: Int?, gender: String?, cashCollected: Int?,
    ): Result<WalkInTicketDto> =
        call { api.createWalkIn(CreateWalkInRequest(hospitalId, doctorId, time, fullName, phone, age, gender, cashCollected)) }.map { it.ticket }

    suspend fun getProfile(): Result<ReceptionProfileDto> = call { api.getProfile() }.map { it.profile }
    suspend fun updateProfile(fullName: String): Result<Unit> =
        call { api.updateProfile(part("fullName", fullName), null) }.map { }

    private fun part(name: String, value: String) = MultipartBody.Part.createFormData(name, value)

    private suspend fun <T> call(block: suspend () -> Response<T>): Result<T> =
        runCatching { block() }.fold(
            onSuccess = { r -> r.body()?.takeIf { r.isSuccessful }?.let { Result.success(it) } ?: Result.failure(Exception(errorMessage(r))) },
            onFailure = { Result.failure(Exception("Could not reach SehatSlot. Check your internet connection and try again.")) },
        )

    private val errorJson = Json { ignoreUnknownKeys = true }

    private fun <T> errorMessage(resp: Response<T>): String {
        val raw = resp.errorBody()?.string()
        val parsed = raw?.let { runCatching { errorJson.decodeFromString(ApiErrorBody.serializer(), it) }.getOrNull() }
        return parsed?.error ?: "Something went wrong (HTTP ${resp.code()}). Please try again."
    }
}
