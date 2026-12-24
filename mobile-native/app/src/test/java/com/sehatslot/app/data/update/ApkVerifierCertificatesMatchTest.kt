package com.sehatslot.app.data.update

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Tests the one piece of ApkVerifier that is pure (no PackageManager/Context needed). */
class ApkVerifierCertificatesMatchTest {

    @Test
    fun `identical non-empty certificate sets match`() {
        assertTrue(ApkVerifier.certificatesMatch(setOf("aa", "bb"), setOf("aa", "bb")))
    }

    @Test
    fun `different certificates never match - this is the tamper-rejection case`() {
        assertFalse(ApkVerifier.certificatesMatch(setOf("aa"), setOf("mm")))
    }

    @Test
    fun `empty sets never match, even to each other - an unreadable signer must never be treated as a pass`() {
        assertFalse(ApkVerifier.certificatesMatch(emptySet(), emptySet()))
        assertFalse(ApkVerifier.certificatesMatch(setOf("aa"), emptySet()))
    }
}
