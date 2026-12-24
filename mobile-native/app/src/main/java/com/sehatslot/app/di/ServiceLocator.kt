package com.sehatslot.app.di

import android.content.Context
import com.sehatslot.app.BuildConfig
import com.sehatslot.app.data.AuthApi
import com.sehatslot.app.data.AuthRepository
import com.sehatslot.app.data.PersistentCookieJar
import com.sehatslot.app.data.update.ApkDownloader
import com.sehatslot.app.data.update.ApkInstaller
import com.sehatslot.app.data.update.ApkVerifier
import com.sehatslot.app.data.update.UpdateManifestFetcher
import com.sehatslot.app.data.update.UpdateRepository
import com.jakewharton.retrofit2.converter.kotlinx.serialization.asConverterFactory
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import java.util.concurrent.TimeUnit

/**
 * Minimal, hand-written DI container for Phase 2 (login/register/session only). Hilt was
 * deliberately left out of this phase to keep the first CI build as low-risk as possible; it can
 * be introduced in a later phase once the native build is proven green, without changing this
 * public surface much (ServiceLocator.authRepository is the one thing screens depend on).
 */
object ServiceLocator {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    @Volatile private var cookieJar: PersistentCookieJar? = null
    @Volatile private var repo: AuthRepository? = null
    @Volatile private var updateRepo: UpdateRepository? = null

    fun authRepository(context: Context): AuthRepository =
        repo ?: synchronized(this) {
            repo ?: build(context).also { repo = it }
        }

    fun updateRepository(context: Context): UpdateRepository =
        updateRepo ?: synchronized(this) {
            updateRepo ?: buildUpdateRepository(context).also { updateRepo = it }
        }

    private fun build(context: Context): AuthRepository {
        val jar = PersistentCookieJar(context).also { cookieJar = it }
        val logging = HttpLoggingInterceptor().apply {
            level = if (BuildConfig.DEBUG) HttpLoggingInterceptor.Level.BASIC else HttpLoggingInterceptor.Level.NONE
        }
        val client = OkHttpClient.Builder()
            .cookieJar(jar)
            .addInterceptor(logging)
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .build()
        val retrofit = Retrofit.Builder()
            .baseUrl(BuildConfig.API_BASE_URL)
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
        return AuthRepository(retrofit.create(AuthApi::class.java), jar)
    }

    private fun buildUpdateRepository(context: Context): UpdateRepository {
        // No cookie jar needed - the manifest/APK hosts (raw.githubusercontent.com, GitHub Releases)
        // are unauthenticated public reads, unrelated to the backend session.
        val client = OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(60, TimeUnit.SECONDS)
            .build()
        val appContext = context.applicationContext
        return UpdateRepository(
            currentVersionCode = BuildConfig.VERSION_CODE,
            fetcher = UpdateManifestFetcher(client, BuildConfig.UPDATE_MANIFEST_URL),
            downloader = ApkDownloader(appContext, client),
            verifier = ApkVerifier(appContext),
            installer = ApkInstaller(appContext),
        )
    }
}
