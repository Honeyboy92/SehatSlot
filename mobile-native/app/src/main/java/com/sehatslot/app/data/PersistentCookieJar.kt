package com.sehatslot.app.data

import android.content.Context
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl

/**
 * File-backed CookieJar so the `sehatslot_session` httpOnly JWT cookie set by POST /auth/login
 * survives an app restart (condition #4: session restoration). OkHttp's default CookieJar is
 * in-memory only and would force a fresh login every time the app process is killed.
 *
 * Stored as plain SharedPreferences for Phase 2. This holds the same signed, httpOnly, 7-day JWT
 * that a browser would already hold in its cookie store - not a new secret - but it is unencrypted
 * on disk, so moving it to EncryptedSharedPreferences/Keystore-backed storage is flagged as a
 * Phase 10 (security hardening) follow-up rather than silently treated as done.
 */
/** Narrow interface AuthRepository depends on, so it can be unit-tested on the plain JVM without an Android Context. */
interface SessionCookieStore {
    fun clear()
}

class PersistentCookieJar(context: Context) : CookieJar, SessionCookieStore {
    private val prefs = context.applicationContext.getSharedPreferences("sehatslot_cookies", Context.MODE_PRIVATE)

    @Synchronized
    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        if (cookies.isEmpty()) return
        val editor = prefs.edit()
        for (cookie in cookies) {
            val key = cookieKey(url.host, cookie.name)
            if (cookie.expiresAt <= System.currentTimeMillis()) {
                editor.remove(key)
            } else {
                editor.putString(key, cookie.toString())
            }
        }
        editor.apply()
    }

    @Synchronized
    override fun loadForRequest(url: HttpUrl): List<Cookie> {
        val prefix = "${url.host}|"
        val now = System.currentTimeMillis()
        return prefs.all.entries
            .filter { it.key.startsWith(prefix) }
            .mapNotNull { (_, raw) -> Cookie.parse(url, raw as String) }
            .filter { it.expiresAt > now }
    }

    @Synchronized
    override fun clear() {
        prefs.edit().clear().apply()
    }

    /** True if we currently hold a (not-yet-expired) session cookie for this host, without a network call. */
    @Synchronized
    fun hasSessionCookie(host: String): Boolean {
        val now = System.currentTimeMillis()
        return prefs.all.entries.any {
            it.key.startsWith("$host|sehatslot_session|") && Cookie.parse(HttpUrl.Builder().scheme("https").host(host).build(), it.value as String)?.let { c -> c.expiresAt > now } == true
        }
    }

    private fun cookieKey(host: String, name: String) = "$host|$name|"
}
