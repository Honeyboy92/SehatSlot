package com.sehatslot.app.data.dto

import kotlinx.serialization.Serializable

@Serializable
data class LoginRequest(val email: String, val password: String, val code: String? = null)

@Serializable
data class VerifyRequest(val email: String, val code: String)

/** Matches auth.ts `publicUser()` plus the role-specific extras `/auth/me` adds. */
@Serializable
data class UserDto(
    val id: Int,
    val role: String,
    val fullName: String,
    val email: String,
    val profilePicture: String? = null,
    val patientCode: String? = null,
    val doctorCode: String? = null,
    val age: Int? = null,
    val verified: Boolean? = null,
    val rejected: Boolean? = null,
)

@Serializable
data class MeResponse(val user: UserDto? = null)

@Serializable
data class UserResponse(val user: UserDto? = null, val emailCode: Boolean = false)

@Serializable
data class VerificationRequiredResponse(val verificationRequired: Boolean = true, val email: String, val expiresInMinutes: Int = 10)

@Serializable
data class ApiErrorBody(val error: String? = null)
