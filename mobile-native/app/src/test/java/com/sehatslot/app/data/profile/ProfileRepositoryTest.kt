package com.sehatslot.app.data.profile

import com.jakewharton.retrofit2.converter.kotlinx.serialization.asConverterFactory
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit

/**
 * Exercises ProfileRepository against a local MockWebServer standing in for
 * server/src/routes/patient.ts and doctor.ts's GET/PUT /profile, mirroring AuthRepositoryTest's
 * approach so this runs in CI without a device/emulator or the live backend.
 */
class ProfileRepositoryTest {
    private lateinit var server: MockWebServer
    private lateinit var repo: ProfileRepository

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        val client = OkHttpClient.Builder().build()
        val json = Json { ignoreUnknownKeys = true }
        val retrofit = Retrofit.Builder()
            .baseUrl(server.url("/api/"))
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
        repo = ProfileRepository(retrofit.create(ProfileApi::class.java))
    }

    @After
    fun tearDown() { server.shutdown() }

    @Test
    fun `getPatientProfile parses profile and subscription`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"profile":{"id":1,"fullName":"Ayesha Khan","email":"ayesha@example.com","patientCode":"SP-P-000001","age":29},
                   "subscription":{"id":5,"plan":"gold","discountPercent":10,"startsAt":"2026-01-01T00:00:00Z","endsAt":"2026-12-31T00:00:00Z"}}""",
            ),
        )

        val result = repo.getPatientProfile()

        assertTrue(result.isSuccess)
        assertEquals("Ayesha Khan", result.getOrNull()?.profile?.fullName)
        assertEquals("gold", result.getOrNull()?.subscription?.plan)
    }

    @Test
    fun `getPatientProfile surfaces server error message`() = runTest {
        server.enqueue(MockResponse().setResponseCode(401).setBody("""{"error":"Not authenticated"}"""))

        val result = repo.getPatientProfile()

        assertTrue(result.isFailure)
        assertEquals("Not authenticated", result.exceptionOrNull()?.message)
    }

    @Test
    fun `updatePatientProfile sends multipart fields and succeeds`() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"ok":true}"""))

        val result = repo.updatePatientProfile("Ayesha Khan Updated", 30)

        assertTrue(result.isSuccess)
        val recorded = server.takeRequest()
        assertEquals("PUT", recorded.method)
        val body = recorded.body.readUtf8()
        assertTrue("multipart body should carry the new full name", body.contains("Ayesha Khan Updated"))
        assertTrue("multipart body should carry the new age", body.contains("30"))
    }

    @Test
    fun `getDoctorProfile parses full doctor profile`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"profile":{"id":2,"fullName":"Dr. Bilal","email":"bilal@example.com","doctorCode":"SP-D-000002",
                   "specialization":"Cardiology","qualifications":"MBBS, FCPS","experienceYears":10,"bio":"Heart specialist",
                   "consultationFee":2000,"isSurgeon":true,"affiliation":"Aga Khan Hospital","verified":true,"rejected":false}}""",
            ),
        )

        val result = repo.getDoctorProfile()

        assertTrue(result.isSuccess)
        val profile = result.getOrNull()?.profile
        assertEquals("Cardiology", profile?.specialization)
        assertTrue(profile?.verified == true)
    }

    @Test
    fun `updateDoctorProfile sends all multipart fields and succeeds`() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"ok":true}"""))

        val result = repo.updateDoctorProfile(
            "Dr. Bilal", "Cardiology", "MBBS, FCPS", 12, "Updated bio", 2500, true, "Aga Khan Hospital",
        )

        assertTrue(result.isSuccess)
        val recorded = server.takeRequest()
        val body = recorded.body.readUtf8()
        assertTrue(body.contains("Cardiology"))
        assertTrue(body.contains("2500"))
    }
}
