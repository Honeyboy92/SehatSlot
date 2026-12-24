package com.sehatslot.app.data.update

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.security.MessageDigest

data class DownloadProgress(val bytesRead: Long, val totalBytes: Long) {
    val percent: Int get() = if (totalBytes <= 0) -1 else ((bytesRead * 100) / totalBytes).toInt()
}

sealed interface DownloadResult {
    data class Success(val file: File, val sha256Hex: String) : DownloadResult
    data class Failure(val message: String) : DownloadResult
}

/**
 * Streams the update APK to app-private external storage (never touches the currently-installed
 * app's own files) and reports progress so the UI can show a real download bar, per requirement #5.
 */
class ApkDownloader(private val context: Context, private val client: OkHttpClient) {

    suspend fun download(url: String, onProgress: (DownloadProgress) -> Unit): DownloadResult = withContext(Dispatchers.IO) {
        val dir = File(context.getExternalFilesDir(null), "updates").apply { mkdirs() }
        val target = File(dir, "sehatslot-update.apk")
        val partial = File(dir, "sehatslot-update.apk.part")

        try {
            val request = Request.Builder().url(url).build()
            client.newCall(request).execute().use { resp ->
                if (!resp.isSuccessful) return@withContext DownloadResult.Failure("Download failed (HTTP ${resp.code}). Please try again.")
                val body = resp.body ?: return@withContext DownloadResult.Failure("Empty download response.")
                val total = body.contentLength()
                val digest = MessageDigest.getInstance("SHA-256")

                body.byteStream().use { input ->
                    partial.outputStream().use { output ->
                        val buffer = ByteArray(64 * 1024)
                        var readSoFar = 0L
                        while (true) {
                            val n = input.read(buffer)
                            if (n == -1) break
                            output.write(buffer, 0, n)
                            digest.update(buffer, 0, n)
                            readSoFar += n
                            onProgress(DownloadProgress(readSoFar, total))
                        }
                    }
                }

                if (!partial.renameTo(target)) return@withContext DownloadResult.Failure("Could not finalize the downloaded update file.")
                val hex = digest.digest().joinToString("") { "%02x".format(it) }
                DownloadResult.Success(target, hex)
            }
        } catch (e: java.io.IOException) {
            partial.delete()
            DownloadResult.Failure("Network error while downloading the update: ${e.message ?: "connection interrupted"}. Please check your connection and try again.")
        } catch (e: Exception) {
            partial.delete()
            DownloadResult.Failure("Could not download the update: ${e.message ?: "unknown error"}.")
        }
    }
}
