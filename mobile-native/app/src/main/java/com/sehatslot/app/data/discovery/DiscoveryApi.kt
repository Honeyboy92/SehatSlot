package com.sehatslot.app.data.discovery

import retrofit2.Response
import retrofit2.http.GET
import retrofit2.http.Path
import retrofit2.http.Query

/** Mirrors server/src/routes/public.ts exactly - these are unauthenticated public endpoints,
 * already used by the existing website, so no new backend work was needed for doctor discovery. */
interface DiscoveryApi {

    @GET("public/specializations")
    suspend fun getSpecializations(): Response<SpecializationsResponse>

    @GET("public/doctors")
    suspend fun searchDoctors(
        @Query("search") search: String? = null,
        @Query("specialization") specialization: String? = null,
        @Query("sort") sort: String? = null,
        @Query("limit") limit: Int = 50,
    ): Response<DoctorsResponse>

    @GET("public/doctors/{id}")
    suspend fun getDoctor(@Path("id") id: Int): Response<DoctorDetailResponse>

    @GET("public/doctors/{id}/days")
    suspend fun getDoctorDays(@Path("id") id: Int, @Query("hospitalId") hospitalId: Int): Response<DoctorDaysResponse>

    @GET("public/doctors/{id}/availability")
    suspend fun getDoctorAvailability(
        @Path("id") id: Int,
        @Query("hospitalId") hospitalId: Int,
        @Query("date") date: String,
    ): Response<DayAvailabilityResponse>
}
