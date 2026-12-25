package com.sehatslot.app.data.profile

import kotlinx.serialization.Serializable

@Serializable
data class PatientProfileDto(
    val id: Int, val fullName: String, val email: String, val profilePicture: String? = null,
    val patientCode: String, val age: Int,
)

@Serializable
data class PatientSubscriptionDto(val id: Int, val plan: String, val discountPercent: Int, val startsAt: String, val endsAt: String)

@Serializable
data class PatientProfileResponse(val profile: PatientProfileDto, val subscription: PatientSubscriptionDto? = null)

@Serializable
data class DoctorProfileDto(
    val id: Int, val fullName: String, val email: String, val profilePicture: String? = null,
    val doctorCode: String, val specialization: String, val qualifications: String, val experienceYears: Int,
    val bio: String? = null, val consultationFee: Int, val isSurgeon: Boolean, val affiliation: String? = null,
    val verified: Boolean, val rejected: Boolean,
)

@Serializable
data class DoctorProfileResponse(val profile: DoctorProfileDto)

@Serializable
data class OkResponse(val ok: Boolean = true)
