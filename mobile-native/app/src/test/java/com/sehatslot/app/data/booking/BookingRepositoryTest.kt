package com.sehatslot.app.data.booking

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
import java.io.File

/**
 * Exercises BookingRepository against a local MockWebServer standing in for
 * server/src/routes/patient.ts's booking/payment/token endpoints. The server itself (not this
 * test) is what guarantees atomic slot locking via DB exclusion constraints (booking.ts) - what
 * this test verifies is that the Android client surfaces every one of the server's real conflict
 * responses honestly, for each scenario the milestone 3 spec calls out explicitly.
 */
class BookingRepositoryTest {
    private lateinit var server: MockWebServer
    private lateinit var repo: BookingRepository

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
        repo = BookingRepository(retrofit.create(BookingApi::class.java))
    }

    @After
    fun tearDown() { server.shutdown() }

    @Test
    fun `createAppointment success returns the reservation and amount due`() = runTest {
        server.enqueue(MockResponse().setResponseCode(201).setBody("""{"appointmentId":501,"amountDue":1500,"requiresPayment":true,"holdMinutes":10}"""))

        val result = repo.createAppointment(doctorId = 7, hospitalId = 3, date = "2026-02-01", time = "10:00")

        assertTrue(result.isSuccess)
        assertEquals(501, result.getOrNull()?.appointmentId)
        assertEquals(1500, result.getOrNull()?.amountDue)
        assertTrue(result.getOrNull()?.requiresPayment == true)
    }

    @Test
    fun `createAppointment surfaces the server's slot-taken conflict - two patients booking the same slot`() = runTest {
        // This is exactly what booking.ts's conflictFrom()/SLOT_MESSAGES produce when the DB
        // exclusion constraint rejects a concurrent second booking for the same slot.
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"Sorry, this slot has just been taken. Please pick another time."}"""))

        val result = repo.createAppointment(doctorId = 7, hospitalId = 3, date = "2026-02-01", time = "10:00")

        assertTrue(result.isFailure)
        assertEquals("Sorry, this slot has just been taken. Please pick another time.", result.exceptionOrNull()?.message)
    }

    @Test
    fun `createAppointment called twice for the same slot - second call surfaces the overlap conflict`() = runTest {
        // Simulates "a patient submits the same booking request twice": the first call succeeds,
        // the second hits uq_patient_time_active / ex_patient_no_overlap on the server.
        server.enqueue(MockResponse().setResponseCode(201).setBody("""{"appointmentId":502,"amountDue":1500,"requiresPayment":true,"holdMinutes":10}"""))
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"You already have an appointment that overlaps this time."}"""))

        val first = repo.createAppointment(doctorId = 7, hospitalId = 3, date = "2026-02-01", time = "10:00")
        val second = repo.createAppointment(doctorId = 7, hospitalId = 3, date = "2026-02-01", time = "10:00")

        assertTrue(first.isSuccess)
        assertTrue(second.isFailure)
        assertEquals("You already have an appointment that overlaps this time.", second.exceptionOrNull()?.message)
    }

    @Test
    fun `submitPayment surfaces a released-hold conflict - reservation expired before payment`() = runTest {
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"Your slot hold expired and the slot was released. Please book again."}"""))
        val tmp = File.createTempFile("screenshot", ".jpg").apply { writeBytes(byteArrayOf(1, 2, 3)) }

        val result = repo.submitPayment(appointmentId = 501, methodId = 1, reference = "TXN12345", payerAccount = null, paidAt = null, screenshot = tmp)

        assertTrue(result.isFailure)
        assertEquals("Your slot hold expired and the slot was released. Please book again.", result.exceptionOrNull()?.message)
        tmp.delete()
    }

    @Test
    fun `submitPayment surfaces duplicate transaction reference conflict - payment fails after reservation`() = runTest {
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"This transaction ID has already been used. Please check the reference number."}"""))
        val tmp = File.createTempFile("screenshot", ".jpg").apply { writeBytes(byteArrayOf(1, 2, 3)) }

        val result = repo.submitPayment(appointmentId = 501, methodId = 1, reference = "TXN12345", payerAccount = null, paidAt = null, screenshot = tmp)

        assertTrue(result.isFailure)
        assertEquals("This transaction ID has already been used. Please check the reference number.", result.exceptionOrNull()?.message)
        tmp.delete()
    }

    @Test
    fun `submitPayment success surfaces the not-yet-confirmed message - never confirmed before verification`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(201).setBody(
                """{"ok":true,"message":"Payment submitted. It is NOT confirmed yet: our accountant checks the transaction ID in the provider account first. Your token appears once it is verified."}""",
            ),
        )
        val tmp = File.createTempFile("screenshot", ".jpg").apply { writeBytes(byteArrayOf(1, 2, 3)) }

        val result = repo.submitPayment(appointmentId = 501, methodId = 1, reference = "TXN12345", payerAccount = "03001234567", paidAt = null, screenshot = tmp)

        assertTrue(result.isSuccess)
        assertTrue(result.getOrNull()?.message?.contains("NOT confirmed yet") == true)
        tmp.delete()
    }

    @Test
    fun `getToken 404s when no token has been issued yet - app reopened before confirmation`() = runTest {
        server.enqueue(MockResponse().setResponseCode(404).setBody("""{"error":"No token has been issued for this appointment yet. It is created after your payment is verified."}"""))

        val result = repo.getToken(501)

        assertTrue(result.isFailure)
        assertTrue(result.exceptionOrNull()?.message?.contains("after your payment is verified") == true)
    }

    @Test
    fun `cancelAppointment surfaces already-cancelled conflict - confirmed appointments cannot be booked or cancelled twice`() = runTest {
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"This booking is cancelled and cannot be cancelled."}"""))

        val result = repo.cancelAppointment(501, "Changed my mind")

        assertTrue(result.isFailure)
    }

    @Test
    fun `getAppointments parses booking history with status and flags`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"appointments":[{"id":501,"bookingCode":"BK-ABC12345","date":"2026-02-01","time":"10:00","endTime":"10:30",
                   "durationMinutes":30,"status":"confirmed","fee":1500,"discount":0,"amountDue":1500,"doctorId":7,"hospitalId":3,
                   "doctorName":"Dr. Bilal","specialization":"Cardiology","hospitalName":"Aga Khan Hospital","canCancel":true,"canReschedule":true}]}""",
            ),
        )

        val result = repo.getAppointments()

        assertTrue(result.isSuccess)
        assertEquals("confirmed", result.getOrNull()?.first()?.status)
        assertTrue(result.getOrNull()?.first()?.canCancel == true)
    }
}
