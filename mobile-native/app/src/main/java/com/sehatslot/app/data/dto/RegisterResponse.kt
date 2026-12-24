package com.sehatslot.app.data.dto

import kotlinx.serialization.Serializable

/**
 * The register-patient and register-doctor endpoints reply with one of three shapes, confirmed by
 * actually calling the real auth.ts logic (local instance of the same code; see Phase 2 report) -
 * not assumed from reading the source alone, which is what missed shape (3) on the first pass:
 *
 * 1. Completed login - patient, mail verification disabled: `user` set (session cookie also set).
 * 2. "Check your email" - mail verification enabled: `verificationRequired` + `email` set.
 * 3. Doctor registration - doctors are NEVER auto-logged-in (hidden until founder verification,
 *    regardless of mail-verification setting): `message` + `doctorCode` set, no `user`, no cookie.
 */
@Serializable
data class RegisterResponse(
    val user: UserDto? = null,
    val verificationRequired: Boolean? = null,
    val email: String? = null,
    val expiresInMinutes: Int? = null,
    val message: String? = null,
    val doctorCode: String? = null,
)
