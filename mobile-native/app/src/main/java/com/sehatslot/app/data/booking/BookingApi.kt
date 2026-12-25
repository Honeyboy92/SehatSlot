package com.sehatslot.app.data.booking

import okhttp3.MultipartBody
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Path

/** Mirrors server/src/routes/patient.ts exactly. No new backend endpoints - the entire booking
 * state machine (hold -> payment -> verification -> confirmed/cancelled) already lives there,
 * backed by DB exclusion constraints for atomic slot locking (see booking.ts's conflictFrom). */
interface BookingApi {

    @GET("patient/payment-methods")
    suspend fun getPaymentMethods(): Response<PaymentMethodsResponse>

    @POST("patient/appointments")
    suspend fun createAppointment(@Body body: CreateAppointmentRequest): Response<CreateAppointmentResponse>

    @GET("patient/appointments")
    suspend fun getAppointments(): Response<AppointmentsResponse>

    @GET("patient/payments")
    suspend fun getPayments(): Response<PatientPaymentsResponse>

    @GET("patient/appointments/{id}")
    suspend fun getAppointment(@Path("id") id: Int): Response<AppointmentDetailResponse>

    @GET("patient/appointments/{id}/token")
    suspend fun getToken(@Path("id") id: Int): Response<TokenResponse>

    @GET("patient/appointments/{id}/receipt")
    suspend fun getReceipt(@Path("id") id: Int): Response<ReceiptResponse>

    @POST("patient/appointments/{id}/cancel")
    suspend fun cancelAppointment(@Path("id") id: Int, @Body body: Map<String, String>): Response<CancelResponse>

    // See AuthApi/ProfileApi's note: @Part must not also carry a string name alongside a named MultipartBody.Part.
    @Multipart
    @POST("patient/appointments/{id}/pay")
    suspend fun submitPayment(
        @Path("id") id: Int,
        @Part methodId: MultipartBody.Part,
        @Part reference: MultipartBody.Part,
        @Part payerAccount: MultipartBody.Part?,
        @Part paidAt: MultipartBody.Part?,
        @Part screenshot: MultipartBody.Part,
    ): Response<OkMessageResponse>
}
