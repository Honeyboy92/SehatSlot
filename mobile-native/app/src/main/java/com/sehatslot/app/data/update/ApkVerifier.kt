package com.sehatslot.app.data.update

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import java.io.File
import java.security.MessageDigest

sealed interface VerificationResult {
    object Ok : VerificationResult
    data class Rejected(val reason: String) : VerificationResult
}

/**
 * Requirement #6: reject a modified or incorrectly-signed APK before installation. Two
 * independent checks must both pass:
 *  1. The downloaded file's own SHA-256 matches the hash the manifest declared.
 *  2. The downloaded APK's package name and signing certificate(s) match this currently-installed
 *     app's own package name and signing certificate(s) - so even a manifest that was itself
 *     compromised (condition: check the actual signature, not just trust the manifest) cannot get
 *     a differently-signed APK installed over SehatSlot.
 */
class ApkVerifier(private val context: Context) {

    fun verify(file: File, expectedSha256Hex: String, expectedPackageName: String): VerificationResult {
        val actualHash = sha256(file)
        if (!actualHash.equals(expectedSha256Hex, ignoreCase = true)) {
            return VerificationResult.Rejected("The downloaded file does not match the expected checksum. It may be corrupted or tampered with.")
        }

        val archiveInfo = readArchiveSigners(file.absolutePath)
            ?: return VerificationResult.Rejected("Could not read the downloaded package - it may not be a valid SehatSlot APK.")

        if (archiveInfo.packageName != expectedPackageName || archiveInfo.packageName != context.packageName) {
            return VerificationResult.Rejected("Package name mismatch. This file is not a valid SehatSlot update.")
        }

        val installedSigners = readInstalledSigners(context.packageName)
            ?: return VerificationResult.Rejected("Could not read the currently installed app's signature.")

        if (!certificatesMatch(installedSigners, archiveInfo.signerHashes)) {
            return VerificationResult.Rejected("This update is not signed with the same certificate as the installed app and was rejected for your safety.")
        }

        return VerificationResult.Ok
    }

    private fun readArchiveSigners(apkPath: String): ArchiveInfo? {
        val pm = context.packageManager
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                @Suppress("DEPRECATION")
                val info = pm.getPackageArchiveInfo(apkPath, PackageManager.GET_SIGNING_CERTIFICATES) ?: return null
                val signers = info.signingInfo?.let {
                    if (it.hasMultipleSigners()) it.apkContentsSigners else it.signingCertificateHistory
                } ?: return null
                ArchiveInfo(info.packageName, signers.map { sha256(it.toByteArray()) }.toSet())
            } else {
                @Suppress("DEPRECATION")
                val info = pm.getPackageArchiveInfo(apkPath, PackageManager.GET_SIGNATURES) ?: return null
                @Suppress("DEPRECATION")
                val signers = info.signatures ?: return null
                ArchiveInfo(info.packageName, signers.map { sha256(it.toByteArray()) }.toSet())
            }
        } catch (e: Exception) {
            null
        }
    }

    private fun readInstalledSigners(packageName: String): Set<String>? {
        val pm = context.packageManager
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val info = pm.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES)
                val signers = info.signingInfo?.let {
                    if (it.hasMultipleSigners()) it.apkContentsSigners else it.signingCertificateHistory
                } ?: return null
                signers.map { sha256(it.toByteArray()) }.toSet()
            } else {
                @Suppress("DEPRECATION")
                val info = pm.getPackageInfo(packageName, PackageManager.GET_SIGNATURES)
                @Suppress("DEPRECATION")
                val signers = info.signatures ?: return null
                signers.map { sha256(it.toByteArray()) }.toSet()
            }
        } catch (e: Exception) {
            null
        }
    }

    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val n = input.read(buffer)
                if (n == -1) break
                digest.update(buffer, 0, n)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private data class ArchiveInfo(val packageName: String, val signerHashes: Set<String>)

    companion object {
        /** Pure, unit-testable: true only if the two certificate-hash sets are non-empty and identical. */
        fun certificatesMatch(installed: Set<String>, candidate: Set<String>): Boolean =
            installed.isNotEmpty() && candidate.isNotEmpty() && installed == candidate
    }
}
