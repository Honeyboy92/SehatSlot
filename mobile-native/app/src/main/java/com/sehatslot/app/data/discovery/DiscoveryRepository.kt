package com.sehatslot.app.data.discovery

import com.sehatslot.app.data.dto.ApiErrorBody
import kotlinx.serialization.json.Json
import retrofit2.Response

class DiscoveryRepository(private val api: DiscoveryApi) {

    suspend fun getSpecializations(): Result<List<String>> =
        call { api.getSpecializations() }.map { it.specializations }

    suspend fun searchDoctors(search: String?, specialization: String?, sort: String?): Result<List<DoctorSummaryDto>> =
        call { api.searchDoctors(search?.takeIf { it.isNotBlank() }, specialization?.takeIf { it.isNotBlank() }, sort) }
            .map { it.doctors }

    suspend fun getDoctor(id: Int): Result<DoctorSummaryDto> =
        call { api.getDoctor(id) }.map { it.doctor }

    suspend fun getDoctorDays(id: Int, hospitalId: Int): Result<List<DoctorDayDto>> =
        call { api.getDoctorDays(id, hospitalId) }.map { it.days }

    suspend fun getDoctorAvailability(id: Int, hospitalId: Int, date: String): Result<DayAvailabilityResponse> =
        call { api.getDoctorAvailability(id, hospitalId, date) }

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
