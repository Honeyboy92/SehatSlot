package com.sehatslot.app.data.update

import kotlinx.coroutines.test.runTest
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test

class UpdateManifestFetcherTest {
    private lateinit var server: MockWebServer
    private lateinit var fetcher: UpdateManifestFetcher

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        fetcher = UpdateManifestFetcher(OkHttpClient(), server.url("/manifest.json").toString())
    }

    @After
    fun tearDown() { server.shutdown() }

    @Test
    fun `parses a well-formed manifest`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"versionCode":3,"versionName":"0.3.0","apkUrl":"https://example.com/app.apk","releaseNotes":"Bug fixes","mandatory":false,"minSupportedVersionCode":1,"sha256":"abc123","packageName":"com.sehatslot.app"}""",
            ),
        )

        val result = fetcher.fetch()

        assertTrue(result.isSuccess)
        val m = result.getOrNull()!!
        assertEquals(3, m.versionCode)
        assertEquals("https://example.com/app.apk", m.apkUrl)
        assertEquals("abc123", m.sha256)
    }

    @Test
    fun `surfaces a failure for a non-2xx response instead of throwing an unhandled exception`() = runTest {
        server.enqueue(MockResponse().setResponseCode(404))

        val result = fetcher.fetch()

        assertTrue(result.isFailure)
    }

    @Test
    fun `surfaces a failure for malformed JSON`() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("not json"))

        val result = fetcher.fetch()

        assertTrue(result.isFailure)
    }
}
