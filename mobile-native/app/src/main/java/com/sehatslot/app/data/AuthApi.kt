package com.sehatslot.app.data

import com.sehatslot.app.data.dto.LoginRequest
import com.sehatslot.app.data.dto.MeResponse
import com.sehatslot.app.data.dto.RegisterResponse
import com.sehatslot.app.data.dto.UserResponse
import com.sehatslot.app.data.dto.VerifyRequest
import okhttp3.MultipartBody
import okhttp3.ResponseBody
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.POST
import retrofit2.http.Part

/** Thin Retrofit mirror of server/src/routes/auth.ts - no auth logic lives here, the backend is the only source of truth. */
interface AuthApi {

    @POST("auth/login")
    suspend fun login(@Body body: LoginRequest): Response<UserResponse>

    // NOTE: these take pre-named MultipartBody.Part values (built by AuthRepository.part()), so the
    // @Part annotations below must NOT also carry a string name - Retrofit throws
    // "@Part parameters using the MultipartBody.Part must not include a part name in the annotation"
    // if both are given. This was a real runtime bug caught only once a test actually exercised
    // registration (see AuthRepositoryTest's doctor-registration test / Phase 2 verification report).
    @Multipart
    @POST("auth/register/patient")
    suspend fun registerPatient(
        @Part fullName: MultipartBody.Part,
        @Part email: MultipartBody.Part,
        @Part password: MultipartBody.Part,
        @Part age: MultipartBody.Part,
        @Part profilePicture: MultipartBody.Part?,
    ): Response<RegisterResponse>

    @Multipart
    @POST("auth/register/doctor")
    suspend fun registerDoctor(
        @Part fullName: MultipartBody.Part,
        @Part email: MultipartBody.Part,
        @Part password: MultipartBody.Part,
        @Part specialization: MultipartBody.Part,
        @Part qualifications: MultipartBody.Part,
        @Part affiliation: MultipartBody.Part,
        @Part experienceYears: MultipartBody.Part,
        @Part profilePicture: MultipartBody.Part?,
    ): Response<RegisterResponse>

    @POST("auth/register/verify")
    suspend fun verify(@Body body: VerifyRequest): Response<RegisterResponse>

    @GET("auth/me")
    suspend fun me(): Response<MeResponse>

    @POST("auth/logout")
    suspend fun logout(): Response<ResponseBody>
}
