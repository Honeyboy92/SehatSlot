package com.sehatslot.app.data.reception

import okhttp3.MultipartBody
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.PUT
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

interface ReceptionApi {
    @GET("reception/hospitals")
    suspend fun getHospitals(): Response<ReceptionHospitalsResponse>

    @GET("reception/board")
    suspend fun getBoard(@Query("hospitalId") hospitalId: Int?): Response<BoardResponse>

    @GET("reception/lookup")
    suspend fun lookup(@Query("code") code: String): Response<LookupResponse>

    @POST("reception/check-in")
    suspend fun checkIn(@Body body: CheckInRequest): Response<CheckInResponse>

    @POST("reception/queue/appointments/{id}/{action}")
    suspend fun queueAction(@Path("id") id: Int, @Path("action") action: String, @Body body: QueueActionRequest): Response<OkResponse>

    @GET("reception/doctors")
    suspend fun getWalkInDoctors(@Query("hospitalId") hospitalId: Int?): Response<WalkInDoctorsResponse>

    @POST("reception/walk-ins")
    suspend fun createWalkIn(@Body body: CreateWalkInRequest): Response<CreateWalkInResponse>

    @GET("reception/profile")
    suspend fun getProfile(): Response<ReceptionProfileResponse>

    // See ProfileApi's note: @Part must NOT also carry a string name when the parameter is already a named MultipartBody.Part.
    @Multipart
    @PUT("reception/profile")
    suspend fun updateProfile(@Part fullName: MultipartBody.Part, @Part profilePicture: MultipartBody.Part?): Response<OkResponse>
}
