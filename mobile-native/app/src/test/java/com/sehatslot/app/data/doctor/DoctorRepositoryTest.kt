package com.sehatslot.app.data.doctor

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

/** Exercises DoctorRepository against a MockWebServer standing in for server/src/routes/doctor.ts.
 * Covers schedule clash / locked-schedule conflicts, prescription creation (write-once, see the
 * amendment-history gap noted in DoctorPatientViewModel), patient lookup, and day-view status
 * transitions (delay/cancel) - all as the server's own 200/409 responses, never guessed client-side. */
class DoctorRepositoryTest {
    private lateinit var server: MockWebServer
    private lateinit var repo: DoctorRepository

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
        repo = DoctorRepository(retrofit.create(DoctorApi::class.java))
    }

    @After
    fun tearDown() { server.shutdown() }

    @Test
    fun `getHospitals parses mine and all`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"mine":[{"id":1,"name":"Aga Khan Hospital","effectiveFee":1500}],"all":[{"id":1,"name":"Aga Khan Hospital"},{"id":2,"name":"Liaquat National"}]}""",
            ),
        )

        val result = repo.getHospitals()

        assertTrue(result.isSuccess)
        assertEquals(1, result.getOrNull()?.mine?.size)
        assertEquals(2, result.getOrNull()?.all?.size)
    }

    @Test
    fun `createSchedule clashing with an existing one surfaces the server 409`() = runTest {
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"This overlaps an existing schedule at this hospital."}"""))

        val result = repo.createSchedule(CreateScheduleRequest(1, 1, "09:00", "13:00", 15, 20))

        assertTrue(result.isFailure)
        assertEquals("This overlaps an existing schedule at this hospital.", result.exceptionOrNull()?.message)
    }

    @Test
    fun `deleteSchedule locked because patients already booked surfaces the server 409`() = runTest {
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"This schedule has upcoming bookings and cannot be removed."}"""))

        val result = repo.deleteSchedule(5)

        assertTrue(result.isFailure)
        assertTrue(result.exceptionOrNull()?.message?.contains("upcoming bookings") == true)
    }

    @Test
    fun `getDay parses appointments and stats`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"date":"2026-02-01","today":"2026-02-01","appointments":[{"id":501,"date":"2026-02-01","time":"10:00","endTime":"10:15",
                   "durationMinutes":15,"status":"confirmed","queueStatus":"waiting","hospitalId":1,"hospitalName":"Aga Khan Hospital",
                   "patientName":"Ayesha Khan","patientCode":"SP-P-000001","tokenNumber":"T-12"}],
                   "stats":{"total":1,"completed":0,"cancelled":0,"inConsultation":0,"waiting":1,"arrived":0,"delayed":0,"walkIns":0}}""",
            ),
        )

        val result = repo.getDay("2026-02-01")

        assertTrue(result.isSuccess)
        assertEquals(1, result.getOrNull()?.appointments?.size)
        assertEquals(1, result.getOrNull()?.stats?.waiting)
    }

    @Test
    fun `delayAppointment sends minutes and reason`() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"ok":true}"""))

        val result = repo.delayAppointment(501, 15, "Running behind")

        assertTrue(result.isSuccess)
        val recorded = server.takeRequest()
        assertTrue(recorded.body.readUtf8().contains("\"minutes\":15"))
    }

    @Test
    fun `cancelAppointment that has already started is rejected by the server`() = runTest {
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"A consultation that has started cannot be cancelled."}"""))

        val result = repo.cancelAppointment(501, "Patient left")

        assertTrue(result.isFailure)
        assertEquals("A consultation that has started cannot be cancelled.", result.exceptionOrNull()?.message)
    }

    @Test
    fun `cancelAppointment success returns the refund amount the server calculated`() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"ok":true,"refundAmount":1500}"""))

        val result = repo.cancelAppointment(501, "Doctor unavailable")

        assertTrue(result.isSuccess)
        assertEquals(1500, result.getOrNull()?.refundAmount)
    }

    @Test
    fun `lookupPatient returns visits and past prescriptions scoped to this doctor`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"patient":{"id":1,"fullName":"Ayesha Khan","patientCode":"SP-P-000001","age":29},
                   "visits":[{"id":10,"date":"2026-01-01","status":"completed"}],
                   "prescriptions":[{"id":3,"createdAt":"2026-01-01T00:00:00Z","notes":"Flu","items":[{"medicine":"Panadol","dosage":"500mg","duration":"5 days"}]}]}""",
            ),
        )

        val result = repo.lookupPatient("SP-P-000001")

        assertTrue(result.isSuccess)
        assertEquals("Ayesha Khan", result.getOrNull()?.patient?.fullName)
        assertEquals(1, result.getOrNull()?.visits?.size)
        assertEquals(1, result.getOrNull()?.prescriptions?.size)
    }

    @Test
    fun `lookupPatient for a patient this doctor never treated is refused by the server`() = runTest {
        server.enqueue(MockResponse().setResponseCode(403).setBody("""{"error":"You have not treated this patient."}"""))

        val result = repo.lookupPatient("SP-P-999999")

        assertTrue(result.isFailure)
        assertEquals("You have not treated this patient.", result.exceptionOrNull()?.message)
    }

    @Test
    fun `createPrescription success returns the new, independent prescription id`() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"prescriptionId":42}"""))

        val result = repo.createPrescription(
            "SP-P-000001", 501, "Flu, rest advised",
            listOf(RxItemDto("Panadol", "500mg", "After meals", "5 days")),
        )

        assertTrue(result.isSuccess)
        assertEquals(42, result.getOrNull())
        val recorded = server.takeRequest()
        assertTrue(recorded.body.readUtf8().contains("\"medicine\":\"Panadol\""))
    }

    @Test
    fun `markAbsent cancels today's not-yet-started bookings and requests refunds`() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"ok":true,"cancelled":3,"skipped":1,"refundRequested":3}"""))

        val result = repo.markAbsent("2026-02-01", 1, "Emergency leave")

        assertTrue(result.isSuccess)
        assertEquals(3, result.getOrNull()?.cancelled)
        assertEquals(3, result.getOrNull()?.refundRequested)
    }
}
