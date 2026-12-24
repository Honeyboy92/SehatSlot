package com.sehatslot.app.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKeys
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl

/** Narrow interface AuthRepository depends on, so it can be unit-tested on the plain JVM without an Android Context. */
interface SessionCookieStore {
    fun clear()
}

/**
 * CookieJar so the `sehatslot_session` httpOnly JWT cookie set by POST /auth/login survives an
 * app restart (restoreSession() re-checks /auth/me using whatever this jar returns). OkHttp's
 * default CookieJar is in-memory only and would force a fresh login on every process restart.
 *
 * Backed by EncryptedSharedPreferences: the file-encryption key is generated inside the Android
 * Keystore (AES256-GCM, hardware-backed where the device supports it) via MasterKeys, and never
 * leaves the Keystore itself - only the already-encrypted cookie bytes are written to disk. This
 * replaces the plain-SharedPreferences version from the first Phase 2 pass per the explicit
 * instruction not to defer this to a later phase.
 */
class PersistentCookieJar(context: Context) : CookieJar, SessionCookieStore {
    private val prefs: SharedPreferences = buildEncryptedPrefs(context.applicationContext)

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

    companion object {
        private const val FILE_NAME = "sehatslot_cookies_enc"

        private fun buildEncryptedPrefs(context: Context): SharedPreferences {
            val masterKeyAlias = MasterKeys.getOrCreate(MasterKeys.AES256_GCM_SPEC)
            return EncryptedSharedPreferences.create(
                FILE_NAME,
                masterKeyAlias,
                context,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
            )
        }
    }
}
