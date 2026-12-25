package com.sehatslot.app.data.profile

import okhttp3.MultipartBody
import retrofit2.Response
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.PUT
import retrofit2.http.Part

/** Mirrors server/src/routes/patient.ts and doctor.ts GET/PUT /profile exactly - no new backend endpoints. */
interface ProfileApi {

    @GET("patient/profile")
    suspend fun getPatientProfile(): Response<PatientProfileResponse>

    // See AuthApi's note: @Part must NOT also carry a string name when the parameter is already a named MultipartBody.Part.
    @Multipart
    @PUT("patient/profile")
    suspend fun updatePatientProfile(
        @Part fullName: MultipartBody.Part,
        @Part age: MultipartBody.Part,
        @Part profilePicture: MultipartBody.Part?,
    ): Response<OkResponse>

    @GET("doctor/profile")
    suspend fun getDoctorProfile(): Response<DoctorProfileResponse>

    @Multipart
    @PUT("doctor/profile")
    suspend fun updateDoctorProfile(
        @Part fullName: MultipartBody.Part,
        @Part specialization: MultipartBody.Part,
        @Part qualifications: MultipartBody.Part,
        @Part experienceYears: MultipartBody.Part,
        @Part bio: MultipartBody.Part,
        @Part consultationFee: MultipartBody.Part,
        @Part isSurgeon: MultipartBody.Part,
        @Part affiliation: MultipartBody.Part,
        @Part profilePicture: MultipartBody.Part?,
    ): Response<OkResponse>
}
