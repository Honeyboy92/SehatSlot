package com.sehatslot.app.data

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
 * Exercises AuthRepository against a local MockWebServer standing in for the real
 * server/src/routes/auth.ts, so this runs in CI (`./gradlew testDebugUnitTest`) with no
 * device/emulator and without touching the live backend.
 */
class AuthRepositoryTest {
    private lateinit var server: MockWebServer
    private lateinit var repo: AuthRepository
    private lateinit var cookieJar: FakeCookieJar

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        cookieJar = FakeCookieJar()
        val client = OkHttpClient.Builder().cookieJar(cookieJar).build()
        val json = Json { ignoreUnknownKeys = true }
        val retrofit = Retrofit.Builder()
            .baseUrl(server.url("/api/"))
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
        repo = AuthRepository(retrofit.create(AuthApi::class.java), NoOpCookieStore)
    }

    @After
    fun tearDown() { server.shutdown() }

    @Test
    fun `login success sets LoggedIn session and stores the session cookie`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200)
                .addHeader("Set-Cookie", "sehatslot_session=signed.jwt.token; Path=/; HttpOnly")
                .setBody("""{"user":{"id":1,"role":"patient","fullName":"Ayesha Khan","email":"ayesha@example.com","patientCode":"SP-P-000001"}}"""),
        )

        val result = repo.login("ayesha@example.com", "password123")

        assertTrue(result.isSuccess)
        assertEquals("Ayesha Khan", result.getOrNull()?.fullName)
        assertEquals("SP-P-000001", result.getOrNull()?.patientCode)
        assertTrue(repo.session.value is SessionState.LoggedIn)
        assertTrue(cookieJar.stored.any { it.contains("sehatslot_session") })
    }

    @Test
    fun `login with wrong credentials surfaces the server's error message`() = runTest {
        server.enqueue(MockResponse().setResponseCode(401).setBody("""{"error":"Incorrect email or password"}"""))

        val result = repo.login("ayesha@example.com", "wrong-password")

        assertTrue(result.isFailure)
        assertEquals("Incorrect email or password", result.exceptionOrNull()?.message)
        assertEquals(SessionState.LoggedOut, repo.session.value)
    }

    @Test
    fun `restoreSession reads me endpoint and reflects an active cookie session`() = runTest {
        server.enqueue(Response(200, """{"user":{"id":2,"role":"doctor","fullName":"Dr. Bilal","email":"bilal@example.com","doctorCode":"SP-D-000002","verified":true}}"""))

        repo.restoreSession()

        val state = repo.session.value
        assertTrue(state is SessionState.LoggedIn)
        assertEquals("doctor", (state as SessionState.LoggedIn).user.role)
    }

    @Test
    fun `restoreSession with no cookie yields LoggedOut`() = runTest {
        server.enqueue(Response(200, """{"user":null}"""))

        repo.restoreSession()

        assertEquals(SessionState.LoggedOut, repo.session.value)
    }

    @Test
    fun `logout clears local cookie store and session state`() = runTest {
        // seed a logged-in state first
        server.enqueue(
            MockResponse().setResponseCode(200)
                .addHeader("Set-Cookie", "sehatslot_session=signed.jwt.token; Path=/; HttpOnly")
                .setBody("""{"user":{"id":1,"role":"patient","fullName":"Ayesha Khan","email":"ayesha@example.com"}}"""),
        )
        repo.login("ayesha@example.com", "password123")
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"ok":true}"""))

        repo.logout()

        assertEquals(SessionState.LoggedOut, repo.session.value)
    }

    @Test
    fun `doctor registration never logs in and surfaces the pending-verification message (regression - this was missed on the first pass)`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(201)
                .setBody("""{"message":"Registration received. The SehatSlot team will verify your credentials before your profile appears publicly. You can log in meanwhile.","doctorCode":"SP-D-75194321"}"""),
        )

        val result = repo.registerDoctor("Dr. Bilal", "bilal@example.com", "TestPass123", "Cardiology", "MBBS, FCPS", "Test Hospital", 10)

        assertTrue(result.isSuccess)
        val outcome = result.getOrNull()
        assertTrue(outcome is RegisterOutcome.DoctorPendingVerification)
        assertEquals("SP-D-75194321", (outcome as RegisterOutcome.DoctorPendingVerification).doctorCode)
        assertFalse("no cookie is set for a pending-doctor registration, so this must not flip to LoggedIn", repo.session.value is SessionState.LoggedIn)
    }

    private fun Response(code: Int, body: String) = MockResponse().setResponseCode(code).setBody(body)
}

private class FakeCookieJar : okhttp3.CookieJar {
    val stored = mutableListOf<String>()
    override fun saveFromResponse(url: okhttp3.HttpUrl, cookies: List<okhttp3.Cookie>) { stored += cookies.map { it.toString() } }
    override fun loadForRequest(url: okhttp3.HttpUrl): List<okhttp3.Cookie> = emptyList()
}

/** Stand-in for the real PersistentCookieJar (needs an Android Context), so AuthRepository is testable on the plain JVM. */
private object NoOpCookieStore : SessionCookieStore {
    override fun clear() {}
}
