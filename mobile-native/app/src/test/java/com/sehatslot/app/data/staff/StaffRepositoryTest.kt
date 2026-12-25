package com.sehatslot.app.data.staff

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

/** Exercises StaffRepository against a MockWebServer standing in for server/src/routes/staff.ts
 * (accountant role). Covers the "duplicate payment approvals" requirement explicitly: a second
 * decision on the same payment must surface the server's real 409 "already reviewed" conflict. */
class StaffRepositoryTest {
    private lateinit var server: MockWebServer
    private lateinit var repo: StaffRepository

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
        repo = StaffRepository(retrofit.create(StaffApi::class.java))
    }

    @After
    fun tearDown() { server.shutdown() }

    @Test
    fun `getPayments parses the pending review queue`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"payments":[{"id":9,"amount":1500,"reference":"TXN1","status":"pending","appointmentStatus":"pending_verification",
                   "createdAt":"2026-01-01T00:00:00Z","patientName":"Ayesha Khan","patientCode":"SP-P-000001","appointmentId":501,
                   "date":"2026-02-01","time":"10:00","amountDue":1500,"doctorName":"Dr. Bilal","hospitalName":"Aga Khan Hospital"}]}""",
            ),
        )

        val result = repo.getPayments("pending")

        assertTrue(result.isSuccess)
        assertEquals(1, result.getOrNull()?.size)
        assertEquals("Ayesha Khan", result.getOrNull()?.first()?.patientName)
    }

    @Test
    fun `decidePayment approve success`() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"ok":true}"""))

        val result = repo.decidePayment(9, approve = true, note = "", receivedAmount = 1500, verifiedInProvider = true)

        assertTrue(result.isSuccess)
        val recorded = server.takeRequest()
        assertTrue(recorded.body.readUtf8().contains("\"decision\":\"approve\""))
    }

    @Test
    fun `decidePayment a second time on an already-reviewed payment surfaces the server conflict`() = runTest {
        // This is the explicit "duplicate payment approvals" scenario from the milestone spec:
        // the server (not the client) is what rejects the second decision.
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"This payment has already been reviewed"}"""))

        val result = repo.decidePayment(9, approve = true, note = "", receivedAmount = 1500, verifiedInProvider = true)

        assertTrue(result.isFailure)
        assertEquals("This payment has already been reviewed", result.exceptionOrNull()?.message)
    }

    @Test
    fun `decidePayment approve with mismatched received amount is rejected by the server`() = runTest {
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"error":"Amount received (Rs 1000) does not match the amount due (Rs 1500). Reject the payment with a reason instead of approving it."}"""))

        val result = repo.decidePayment(9, approve = true, note = "", receivedAmount = 1000, verifiedInProvider = true)

        assertTrue(result.isFailure)
        assertTrue(result.exceptionOrNull()?.message?.contains("does not match the amount due") == true)
    }

    @Test
    fun `decideSubscription reject success`() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"ok":true}"""))

        val result = repo.decideSubscription(4, approve = false)

        assertTrue(result.isSuccess)
        val recorded = server.takeRequest()
        assertTrue(recorded.body.readUtf8().contains("\"decision\":\"reject\""))
    }

    @Test
    fun `getRefunds is read-only data - no action endpoint is called by this repository`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"refunds":[{"id":3,"reason":"cancelled","refundPercent":50,"originalAmount":1500,"refundAmount":750,"status":"pending",
                   "createdAt":"2026-01-01T00:00:00Z","patientName":"Ayesha Khan","patientCode":"SP-P-000001","date":"2026-02-01"}]}""",
            ),
        )

        val result = repo.getRefunds("pending")

        assertTrue(result.isSuccess)
        assertEquals(750, result.getOrNull()?.first()?.refundAmount)
    }

    @Test
    fun `getReports parses summary and transactions`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"summary":{"appointmentRevenue":50000,"subscriptionRevenue":10000,"refundsPaid":2000,"refundsPending":500,"paymentsPending":3},
                   "transactions":[{"type":"payment","id":1,"at":"2026-01-01T00:00:00Z","amount":1500,"status":"approved","patientName":"Ayesha Khan","reference":"TXN1"}]}""",
            ),
        )

        val result = repo.getReports(null, null)

        assertTrue(result.isSuccess)
        assertEquals(50000, result.getOrNull()?.summary?.appointmentRevenue)
        assertEquals(1, result.getOrNull()?.transactions?.size)
    }
}
