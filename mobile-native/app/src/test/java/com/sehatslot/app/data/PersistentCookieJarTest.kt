package com.sehatslot.app.data

import androidx.test.core.app.ApplicationProvider
import okhttp3.Cookie
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * Runs the real EncryptedSharedPreferences/Android-Keystore code path on the JVM via Robolectric
 * (no physical device/emulator available in this environment). A brand-new PersistentCookieJar
 * instance reading back what an earlier instance wrote is the closest automated equivalent of
 * "the app was killed and relaunched" that can run in CI; it is not a substitute for the real
 * force-close test on an actual phone, which the deliverable APK is for.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class PersistentCookieJarTest {

    private val url = "https://sehatslot.vercel.app/api/auth/me".toHttpUrl()

    @Test
    fun `cookie written by one jar instance is readable by a brand-new instance (simulated app restart)`() {
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        val firstLaunch = PersistentCookieJar(context)
        val cookie = Cookie.Builder()
            .name("sehatslot_session").value("header.payload.signature")
            .domain("sehatslot.vercel.app").path("/").httpOnly()
            .expiresAt(System.currentTimeMillis() + 7 * 24 * 3600 * 1000)
            .build()

        firstLaunch.saveFromResponse(url, listOf(cookie))

        // A fresh instance, as happens when MainActivity/ServiceLocator re-run after the process was killed.
        val afterRestart = PersistentCookieJar(context)
        val restored = afterRestart.loadForRequest(url)

        assertEquals(1, restored.size)
        assertEquals("header.payload.signature", restored[0].value)
        assertTrue(afterRestart.hasSessionCookie("sehatslot.vercel.app"))
    }

    @Test
    fun `clear (logout) removes the cookie so a later instance has no session to resend`() {
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        val jar = PersistentCookieJar(context)
        val cookie = Cookie.Builder()
            .name("sehatslot_session").value("header.payload.signature")
            .domain("sehatslot.vercel.app").path("/").httpOnly()
            .expiresAt(System.currentTimeMillis() + 3600_000)
            .build()
        jar.saveFromResponse(url, listOf(cookie))
        assertTrue(jar.hasSessionCookie("sehatslot.vercel.app"))

        jar.clear()

        assertTrue(jar.loadForRequest(url).isEmpty())
        val afterRestart = PersistentCookieJar(context)
        assertTrue("logged-out state must survive a restart too", afterRestart.loadForRequest(url).isEmpty())
    }

    @Test
    fun `an expired cookie is not returned (so a stale local copy is never resent)`() {
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        val jar = PersistentCookieJar(context)
        val expired = Cookie.Builder()
            .name("sehatslot_session").value("old-token")
            .domain("sehatslot.vercel.app").path("/")
            .expiresAt(System.currentTimeMillis() - 1000)
            .build()

        jar.saveFromResponse(url, listOf(expired))

        assertTrue(jar.loadForRequest(url).isEmpty())
    }
}
