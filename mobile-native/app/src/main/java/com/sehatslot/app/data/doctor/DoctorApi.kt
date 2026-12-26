package com.sehatslot.app.data.doctor

import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path
import retrofit2.http.Query

interface DoctorApi {
    @GET("doctor/hospitals")
    suspend fun getHospitals(): Response<DoctorHospitalsResponse>

    @POST("doctor/hospitals/link")
    suspend fun linkHospital(@Body body: LinkHospitalRequest): Response<OkResponse>

    @GET("doctor/schedules")
    suspend fun getSchedules(): Response<SchedulesResponse>

    @POST("doctor/schedules")
    suspend fun createSchedule(@Body body: CreateScheduleRequest): Response<OkResponse>

    @PUT("doctor/schedules/{id}")
    suspend fun updateSchedule(@Path("id") id: Int, @Body body: UpdateScheduleRequest): Response<OkResponse>

    @DELETE("doctor/schedules/{id}")
    suspend fun deleteSchedule(@Path("id") id: Int): Response<OkResponse>

    @GET("doctor/exceptions")
    suspend fun getExceptions(): Response<ExceptionsResponse>

    @POST("doctor/exceptions")
    suspend fun createException(@Body body: CreateExceptionRequest): Response<OkResponse>

    @DELETE("doctor/exceptions/{id}")
    suspend fun deleteException(@Path("id") id: Int): Response<OkResponse>

    @GET("doctor/appointments")
    suspend fun getAppointments(@Query("scope") scope: String): Response<DoctorAppointmentsResponse>

    @GET("doctor/day")
    suspend fun getDay(@Query("date") date: String?): Response<DayResponse>

    @GET("doctor/appointments/{id}/detail")
    suspend fun getAppointmentDetail(@Path("id") id: Int): Response<DoctorAppointmentDetailResponse>

    @POST("doctor/appointments/{id}/accept")
    suspend fun acceptAppointment(@Path("id") id: Int): Response<OkResponse>

    @POST("doctor/appointments/{id}/delay")
    suspend fun delayAppointment(@Path("id") id: Int, @Body body: DelayRequest): Response<OkResponse>

    @POST("doctor/appointments/{id}/cancel")
    suspend fun cancelAppointment(@Path("id") id: Int, @Body body: ReasonRequest): Response<CancelResultResponse>

    @POST("doctor/absent")
    suspend fun markAbsent(@Body body: AbsentRequest): Response<AbsentResponse>

    @GET("doctor/patients/lookup")
    suspend fun lookupPatient(@Query("code") code: String): Response<PatientLookupResponse>

    @POST("doctor/prescriptions")
    suspend fun createPrescription(@Body body: CreatePrescriptionRequest): Response<CreatePrescriptionResponse>

    @GET("doctor/prescriptions")
    suspend fun getPrescriptions(): Response<PrescriptionsResponse>
}
