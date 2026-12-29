package com.sehatslot.app.di

import android.content.Context
import com.sehatslot.app.BuildConfig
import com.sehatslot.app.data.AuthApi
import com.sehatslot.app.data.AuthRepository
import com.sehatslot.app.data.PersistentCookieJar
import com.sehatslot.app.data.booking.BookingApi
import com.sehatslot.app.data.booking.BookingRepository
import com.sehatslot.app.data.discovery.DiscoveryApi
import com.sehatslot.app.data.discovery.DiscoveryRepository
import com.sehatslot.app.data.doctor.DoctorApi
import com.sehatslot.app.data.doctor.DoctorRepository
import com.sehatslot.app.data.profile.ProfileApi
import com.sehatslot.app.data.profile.ProfileRepository
import com.sehatslot.app.data.reception.ReceptionApi
import com.sehatslot.app.data.reception.ReceptionRepository
import com.sehatslot.app.data.staff.StaffApi
import com.sehatslot.app.data.staff.StaffRepository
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
 * Minimal, hand-written DI container. Hilt was deliberately left out to keep the first CI build
 * low-risk; it can be introduced later without changing this public surface much.
 */
object ServiceLocator {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    @Volatile private var cookieJar: PersistentCookieJar? = null
    @Volatile private var backendRetrofit: Retrofit? = null
    @Volatile private var repo: AuthRepository? = null
    @Volatile private var profileRepo: ProfileRepository? = null
    @Volatile private var discoveryRepo: DiscoveryRepository? = null
    @Volatile private var bookingRepo: BookingRepository? = null
    @Volatile private var staffRepo: StaffRepository? = null
    @Volatile private var doctorRepo: DoctorRepository? = null
    @Volatile private var receptionRepo: ReceptionRepository? = null
    @Volatile private var updateRepo: UpdateRepository? = null

    fun authRepository(context: Context): AuthRepository =
        repo ?: synchronized(this) {
            repo ?: AuthRepository(backendRetrofit(context).create(AuthApi::class.java), cookieJarFor(context)).also { repo = it }
        }

    /** Reuses the same cookie-authenticated client as AuthRepository - these are authenticated endpoints. */
    fun profileRepository(context: Context): ProfileRepository =
        profileRepo ?: synchronized(this) {
            profileRepo ?: ProfileRepository(backendRetrofit(context).create(ProfileApi::class.java)).also { profileRepo = it }
        }

    /** The public discovery endpoints under /api/public need no session cookie, but reusing the
     * same client is harmless (an anonymous request just carries no cookie) and avoids a third
     * OkHttp client. */
    fun discoveryRepository(context: Context): DiscoveryRepository =
        discoveryRepo ?: synchronized(this) {
            discoveryRepo ?: DiscoveryRepository(backendRetrofit(context).create(DiscoveryApi::class.java)).also { discoveryRepo = it }
        }

    /** Booking needs the authenticated session cookie (patientRouter.use(requireRole('patient'))),
     * same client as auth/profile. */
    fun bookingRepository(context: Context): BookingRepository =
        bookingRepo ?: synchronized(this) {
            bookingRepo ?: BookingRepository(backendRetrofit(context).create(BookingApi::class.java)).also { bookingRepo = it }
        }

    /** Accountant-only endpoints (staff.ts: requireRole('accountant','founder')) - same
     * authenticated client as auth/profile/booking. */
    fun staffRepository(context: Context): StaffRepository =
        staffRepo ?: synchronized(this) {
            staffRepo ?: StaffRepository(backendRetrofit(context).create(StaffApi::class.java)).also { staffRepo = it }
        }

    /** Doctor-only endpoints (doctor.ts: requireRole('doctor')) - same authenticated client. */
    fun doctorRepository(context: Context): DoctorRepository =
        doctorRepo ?: synchronized(this) {
            doctorRepo ?: DoctorRepository(backendRetrofit(context).create(DoctorApi::class.java)).also { doctorRepo = it }
        }

    /** Receptionist-only endpoints (reception.ts: requireRole('receptionist')) - same authenticated client. */
    fun receptionRepository(context: Context): ReceptionRepository =
        receptionRepo ?: synchronized(this) {
            receptionRepo ?: ReceptionRepository(backendRetrofit(context).create(ReceptionApi::class.java)).also { receptionRepo = it }
        }

    fun updateRepository(context: Context): UpdateRepository =
        updateRepo ?: synchronized(this) {
            updateRepo ?: buildUpdateRepository(context).also { updateRepo = it }
        }

    private fun cookieJarFor(context: Context): PersistentCookieJar =
        cookieJar ?: synchronized(this) { cookieJar ?: PersistentCookieJar(context.applicationContext).also { cookieJar = it } }

    fun operations(context: Context) = backendRetrofit(context).create(com.sehatslot.app.ui.operations.OperationsApi::class.java)

    private fun backendRetrofit(context: Context): Retrofit =
        backendRetrofit ?: synchronized(this) {
            backendRetrofit ?: buildBackendRetrofit(context).also { backendRetrofit = it }
        }

    private fun buildBackendRetrofit(context: Context): Retrofit {
        val jar = cookieJarFor(context)
        val logging = HttpLoggingInterceptor().apply {
            level = if (BuildConfig.DEBUG) HttpLoggingInterceptor.Level.BASIC else HttpLoggingInterceptor.Level.NONE
        }
        val client = OkHttpClient.Builder()
            .cookieJar(jar)
            .addInterceptor(com.sehatslot.app.ui.auth.Verification)
            .addInterceptor(logging)
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .build()
        return Retrofit.Builder()
            .baseUrl(BuildConfig.API_BASE_URL)
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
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
