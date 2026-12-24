package com.sehatslot.app.data.update

/** Pure decision logic, deliberately free of any Android/network type so it is trivially unit-testable. */
data class UpdateDecision(
    val updateAvailable: Boolean,
    val mandatory: Boolean,
)

object VersionComparator {
    fun decide(currentVersionCode: Int, manifest: UpdateManifest): UpdateDecision {
        val updateAvailable = manifest.versionCode > currentVersionCode
        val mandatory = updateAvailable && (manifest.mandatory || currentVersionCode < manifest.minSupportedVersionCode)
        return UpdateDecision(updateAvailable = updateAvailable, mandatory = mandatory)
    }
}
