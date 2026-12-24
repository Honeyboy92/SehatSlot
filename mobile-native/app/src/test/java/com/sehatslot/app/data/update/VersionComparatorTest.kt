package com.sehatslot.app.data.update

import org.junit.Assert.assertEquals
import org.junit.Test

class VersionComparatorTest {

    private fun manifest(versionCode: Int, mandatory: Boolean = false, minSupported: Int = 0) = UpdateManifest(
        versionCode = versionCode, versionName = "v$versionCode", apkUrl = "https://example.com/app.apk",
        releaseNotes = "notes", mandatory = mandatory, minSupportedVersionCode = minSupported, sha256 = "deadbeef",
    )

    @Test
    fun `no update when remote version is not newer`() {
        assertEquals(UpdateDecision(updateAvailable = false, mandatory = false), VersionComparator.decide(5, manifest(5)))
        assertEquals(UpdateDecision(updateAvailable = false, mandatory = false), VersionComparator.decide(5, manifest(4)))
    }

    @Test
    fun `optional update when remote is newer and not flagged mandatory`() {
        assertEquals(UpdateDecision(updateAvailable = true, mandatory = false), VersionComparator.decide(5, manifest(6)))
    }

    @Test
    fun `mandatory when manifest explicitly flags it`() {
        assertEquals(UpdateDecision(updateAvailable = true, mandatory = true), VersionComparator.decide(5, manifest(6, mandatory = true)))
    }

    @Test
    fun `mandatory when installed version is below minSupportedVersionCode even if not explicitly flagged`() {
        assertEquals(UpdateDecision(updateAvailable = true, mandatory = true), VersionComparator.decide(3, manifest(6, mandatory = false, minSupported = 4)))
    }

    @Test
    fun `not mandatory for an optional update even if installed happens to be old, as long as it meets minSupported`() {
        assertEquals(UpdateDecision(updateAvailable = true, mandatory = false), VersionComparator.decide(4, manifest(6, mandatory = false, minSupported = 4)))
    }
}
