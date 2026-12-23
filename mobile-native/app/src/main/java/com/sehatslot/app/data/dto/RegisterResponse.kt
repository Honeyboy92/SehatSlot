package com.sehatslot.app.data.dto

import kotlinx.serialization.Serializable

/**
 * The register-patient and register-doctor endpoints reply with either a completed login (`user`
 * set, mail verification disabled) or a 202 "check your email" response (`verificationRequired` +
 * `email` set). Both shapes land here so the repository can branch on which fields are present
 * instead of needing two response types.
 */
@Serializable
data class RegisterResponse(
    val user: UserDto? = null,
    val verificationRequired: Boolean? = null,
    val email: String? = null,
    val expiresInMinutes: Int? = null,
)
