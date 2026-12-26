package com.sehatslot.app.data.reception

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

/** Exercises ReceptionRepository against a MockWebServer standing in for server/src/routes/reception.ts.
 * Covers invalid/foreign-hospital QR codes, duplicate check-in (the server's own "already checked in"
 * conflict), skip requiring a reason, and the free-slot walk-in flow - never guessed client-side. */
class ReceptionRepositoryTest {
    private lateinit var server: MockWebServer
    private lateinit var repo: ReceptionRepository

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
        repo = ReceptionRepository(retrofit.create(ReceptionApi::class.java))
    }

    @After
    fun tearDown() { server.shutdown() }

    @Test
    fun `getHospitals parses the assigned hospital list`() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"hospitals":[{"id":1,"name":"Aga Khan Hospital"}]}"""))

        val result = repo.getHospitals()

        assertTrue(result.isSuccess)
        assertEquals("Aga Khan Hospital", result.getOrNull()?.first()?.name)
    }

    @Test
    fun `lookup for an invalid QR code surfaces the server 404`() = runTest {
        server.enqueue(MockResponse().setResponseCode(404).setBody("""{"error":"No token found for this code"}"""))

        val result = repo.lookup("BOGUS-CODE")

        assertTrue(result.isFailure)
        assertEquals("No token found for this code", result.exceptionOrNull()?.message)
    }

    @Test
    fun `lookup for a booking at a hospital this account is not assigned to is refused`() = runTest {
        server.enqueue(MockResponse().setResponseCode(403).setBody("""{"error":"This booking belongs to a hospital you are not assigned to"}"""))

        val result = repo.lookup("SP-ABC123")

        assertTrue(result.isFailure)
        assertTrue(result.exceptionOrNull()?.message?.contains("not assigned to") == true)
    }

    @Test
    fun `lookup success parses the token and appointment details`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"token":{"tokenNumber":"T-12","verificationCode":"SP-ABC123","appointmentId":501,"date":"2026-02-01","time":"10:00",
                   "appointmentStatus":"confirmed","patientName":"Ayesha Khan","patientCode":"SP-P-000001","doctorName":"Dr. Bilal",
                   "hospitalName":"Aga Khan Hospital","hospitalId":1,"isToday":true,"queueStatus":"waiting"}}""",
            ),
        )

        val result = repo.lookup("SP-ABC123")

        assertTrue(result.isSuccess)
        assertEquals("Ayesha Khan", result.getOrNull()?.patientName)
        assertEquals(501, result.getOrNull()?.appointmentId)
    }

    @Test
    fun `checkIn a patient who was already checked in surfaces the server conflict`() = runTest {
        // Duplicate-scan protection is the server's job (reception.ts's checkIn), not this client's.
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"This patient has already been checked in"}"""))

        val result = repo.checkIn("SP-ABC123", null, "qr")

        assertTrue(result.isFailure)
        assertEquals("This patient has already been checked in", result.exceptionOrNull()?.message)
    }

    @Test
    fun `checkIn success returns the appointment id`() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"ok":true,"appointmentId":501}"""))

        val result = repo.checkIn("SP-ABC123", null, "qr")

        assertTrue(result.isSuccess)
        assertEquals(501, result.getOrNull())
        val recorded = server.takeRequest()
        assertTrue(recorded.body.readUtf8().contains("\"method\":\"qr\""))
    }

    @Test
    fun `skip without a sufficient reason is rejected by the server`() = runTest {
        server.enqueue(MockResponse().setResponseCode(400).setBody("""{"error":"Please give a short reason (for example: not present when called)"}"""))

        val result = repo.skip(501, "no")

        assertTrue(result.isFailure)
        assertTrue(result.exceptionOrNull()?.message?.contains("short reason") == true)
    }

    @Test
    fun `recall success`() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"ok":true}"""))

        val result = repo.recall(501)

        assertTrue(result.isSuccess)
        val recorded = server.takeRequest()
        assertTrue(recorded.path?.endsWith("/queue/appointments/501/recall") == true)
    }

    @Test
    fun `getWalkInDoctors parses today's free slots`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"date":"2026-02-01","hospitalId":1,"doctors":[{"id":9,"name":"Dr. Bilal","specialization":"ENT","fee":1500,
                   "freeSlots":[{"time":"11:00","end":"11:15"},{"time":"11:15","end":"11:30"}],"nextFree":"11:00"}]}""",
            ),
        )

        val result = repo.getWalkInDoctors(1)

        assertTrue(result.isSuccess)
        assertEquals(2, result.getOrNull()?.doctors?.first()?.freeSlots?.size)
    }

    @Test
    fun `createWalkIn into a slot that just filled up is rejected by the server`() = runTest {
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"This slot is no longer available."}"""))

        val result = repo.createWalkIn(1, 9, "11:00", "Bilal Ahmed", "03001234567", 30, "male", 1500)

        assertTrue(result.isFailure)
        assertEquals("This slot is no longer available.", result.exceptionOrNull()?.message)
    }

    @Test
    fun `createWalkIn success returns the printed ticket`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"ok":true,"ticket":{"appointmentId":601,"tokenNumber":"W-3","patientName":"Bilal Ahmed","doctorName":"Dr. Bilal","time":"11:00"}}""",
            ),
        )

        val result = repo.createWalkIn(1, 9, "11:00", "Bilal Ahmed", "03001234567", 30, "male", 1500)

        assertTrue(result.isSuccess)
        assertEquals("W-3", result.getOrNull()?.tokenNumber)
    }
}
