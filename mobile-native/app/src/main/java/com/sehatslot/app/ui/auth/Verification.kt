package com.sehatslot.app.ui.auth

import android.annotation.SuppressLint
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.sehatslot.app.BuildConfig
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import okhttp3.Interceptor
import okhttp3.Response
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.json.JSONTokener
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

// A 428 from our API is issued before any business action. Never replay a completed operation.
object Verification : Interceptor {
    private class Check(val url: String) {
        val latch = CountDownLatch(1)
        @Volatile var token: String? = null
        fun finish(value: String?) {
            token = value
            latch.countDown()
        }
    }
    private val pending = MutableStateFlow<Check?>(null)
    override fun intercept(chain: Interceptor.Chain): Response {
        val original = chain.request()
        val request = if (original.method == "POST" && original.url.host == BuildConfig.API_BASE_URL.toHttpUrl().host)
            original.newBuilder().header("X-SehatSlot-Verify", "1").build() else original
        val response = chain.proceed(request)
        val site = response.header("X-SehatSlot-Site") ?: return response
        val action = response.header("X-SehatSlot-Action") ?: return response
        val base = BuildConfig.API_BASE_URL.toHttpUrl()
        if (response.code != 428 || request.method != "POST" || !base.isHttps ||
            request.url.host != base.host || request.url.port != base.port || !request.url.isHttps ||
            response.request.url != request.url || request.body?.isOneShot() == true ||
            !site.matches(Regex("[-_a-zA-Z0-9]{3,100}")) || !action.matches(Regex("[a-z]{1,32}"))) return response
        val check = Check("https://"+base.host+"/verification.html#site="+site+"&action="+action)
        if (!pending.compareAndSet(null, check)) return response
        response.close()
        try {
            if (!check.latch.await(120, TimeUnit.SECONDS)) throw IOException("Security check timed out")
            val token = check.token ?: throw IOException("Verification cancelled")
            if (chain.call().isCanceled()) throw IOException("Cancelled")
            return chain.proceed(request.newBuilder().header("X-SehatSlot-Turnstile", token).build())
        } catch (e: InterruptedException) {
            Thread.currentThread().interrupt()
            throw IOException("Verification interrupted")
        } finally { pending.compareAndSet(check, null) }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Composable
    fun Dialog() {
        val current by pending.collectAsState()
        val check = current ?: return
        key(check) {
            var web by remember { mutableStateOf<WebView?>(null) }
            AlertDialog(onDismissRequest = { check.finish(null) }, title = { Text("Security check") },
                confirmButton = { TextButton(onClick = { check.finish(null) }) { Text("Cancel") } },
                text = {
                    AndroidView(modifier = Modifier.fillMaxWidth().height(205.dp), factory = { context ->
                        WebView(context).apply {
                            settings.allowContentAccess = false
                            settings.allowFileAccess = false
                            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                            settings.javaScriptEnabled = true
                            settings.domStorageEnabled = true
                            webViewClient = object : WebViewClient() {
                                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                                    if (request.isForMainFrame) request.url.toString() != check.url
                                    else request.url.scheme != "https" || request.url.host != "challenges.cloudflare.com"
                            }
                            web = this
                            loadUrl(check.url)
                        }
                    })
                })
            LaunchedEffect(web) {
                val view = web ?: return@LaunchedEffect
                while (check.latch.count > 0) {
                    delay(400)
                    if (view.url == check.url) view.evaluateJavascript("window.sehatResult || null") { json ->
                        val token = runCatching { JSONTokener(json).nextValue() as? String }.getOrNull()
                        if (view.url == check.url && token != null && token.matches(Regex("[!-~]{1,2048}")))
                            check.finish(token)
                    }
                }
            }
            DisposableEffect(check) { onDispose { web?.stopLoading(); web?.destroy() } }
        }
    }
}
