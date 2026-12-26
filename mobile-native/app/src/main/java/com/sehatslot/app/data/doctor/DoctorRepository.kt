package com.sehatslot.app.data.doctor

import com.sehatslot.app.data.dto.ApiErrorBody
import kotlinx.serialization.json.Json
import retrofit2.Response

class DoctorRepository(private val api: DoctorApi) {

    suspend fun getHospitals(): Result<DoctorHospitalsResponse> = call { api.getHospitals() }
    suspend fun linkHospital(hospitalId: Int): Result<Unit> = call { api.linkHospital(LinkHospitalRequest(hospitalId)) }.map { }

    suspend fun getSchedules(): Result<List<ScheduleDto>> = call { api.getSchedules() }.map { it.schedules }
    suspend fun createSchedule(req: CreateScheduleRequest): Result<Unit> = call { api.createSchedule(req) }.map { }
    suspend fun updateSchedule(id: Int, req: UpdateScheduleRequest): Result<Unit> = call { api.updateSchedule(id, req) }.map { }
    suspend fun deleteSchedule(id: Int): Result<Unit> = call { api.deleteSchedule(id) }.map { }

    suspend fun getExceptions(): Result<List<ExceptionDto>> = call { api.getExceptions() }.map { it.exceptions }
    suspend fun createException(req: CreateExceptionRequest): Result<Unit> = call { api.createException(req) }.map { }
    suspend fun deleteException(id: Int): Result<Unit> = call { api.deleteException(id) }.map { }

    suspend fun getAppointments(scope: String): Result<List<DoctorAppointmentDto>> = call { api.getAppointments(scope) }.map { it.appointments }
    suspend fun getDay(date: String?): Result<DayResponse> = call { api.getDay(date) }
    suspend fun getAppointmentDetail(id: Int): Result<DoctorAppointmentDetailResponse> = call { api.getAppointmentDetail(id) }
    suspend fun acceptAppointment(id: Int): Result<Unit> = call { api.acceptAppointment(id) }.map { }
    suspend fun delayAppointment(id: Int, minutes: Int, reason: String): Result<Unit> = call { api.delayAppointment(id, DelayRequest(minutes, reason)) }.map { }
    suspend fun cancelAppointment(id: Int, reason: String): Result<CancelResultResponse> = call { api.cancelAppointment(id, ReasonRequest(reason)) }
    suspend fun markAbsent(date: String, hospitalId: Int?, reason: String): Result<AbsentResponse> = call { api.markAbsent(AbsentRequest(date, hospitalId, reason)) }

    suspend fun lookupPatient(code: String): Result<PatientLookupResponse> = call { api.lookupPatient(code) }
    suspend fun createPrescription(patientCode: String, appointmentId: Int?, notes: String, items: List<RxItemDto>): Result<Int> =
        call { api.createPrescription(CreatePrescriptionRequest(patientCode, appointmentId, notes, items)) }.map { it.prescriptionId }
    suspend fun getPrescriptions(): Result<List<PrescriptionListItemDto>> = call { api.getPrescriptions() }.map { it.prescriptions }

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
