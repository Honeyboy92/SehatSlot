package com.sehatslot.app.data.booking

import com.sehatslot.app.data.dto.ApiErrorBody
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.asRequestBody
import retrofit2.Response
import java.io.File

class BookingRepository(private val api: BookingApi) {

    suspend fun getPaymentMethods(): Result<List<PaymentMethodDto>> = call { api.getPaymentMethods() }.map { it.methods }

    suspend fun createAppointment(doctorId: Int, hospitalId: Int, date: String, time: String): Result<CreateAppointmentResponse> =
        call { api.createAppointment(CreateAppointmentRequest(doctorId, hospitalId, date, time)) }

    suspend fun getAppointments(): Result<List<AppointmentDto>> = call { api.getAppointments() }.map { it.appointments }

    suspend fun getPayments(): Result<PatientPaymentsResponse> = call { api.getPayments() }

    suspend fun getAppointment(id: Int): Result<AppointmentDetailResponse> = call { api.getAppointment(id) }

    suspend fun getToken(id: Int): Result<TokenDto> = call { api.getToken(id) }.map { it.token }

    suspend fun getReceipt(id: Int): Result<ReceiptDto> = call { api.getReceipt(id) }.map { it.receipt }

    suspend fun cancelAppointment(id: Int, reason: String): Result<CancelResponse> =
        call { api.cancelAppointment(id, mapOf("reason" to reason)) }

    suspend fun submitPayment(
        appointmentId: Int, methodId: Int, reference: String, payerAccount: String?, paidAt: String?, screenshot: File,
    ): Result<OkMessageResponse> =
        call {
            api.submitPayment(
                appointmentId,
                part("methodId", methodId.toString()),
                part("reference", reference),
                payerAccount?.let { part("payerAccount", it) },
                paidAt?.let { part("paidAt", it) },
                MultipartBody.Part.createFormData("screenshot", screenshot.name, screenshot.asRequestBody("image/*".toMediaType())),
            )
        }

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
