package com.sehatslot.app.data.update

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request

/** Fetches and parses the update manifest. Kept separate from AuthApi's Retrofit client since this hits a different host (raw.githubusercontent.com, not the backend). */
class UpdateManifestFetcher(private val client: OkHttpClient, private val manifestUrl: String) {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    suspend fun fetch(): Result<UpdateManifest> = withContext(Dispatchers.IO) {
        runCatching {
            val request = Request.Builder().url(manifestUrl).header("Cache-Control", "no-cache").build()
            client.newCall(request).execute().use { resp ->
                if (!resp.isSuccessful) error("Update manifest request failed (HTTP ${resp.code})")
                val body = resp.body?.string() ?: error("Empty update manifest response")
                json.decodeFromString(UpdateManifest.serializer(), body)
            }
        }
    }
}
