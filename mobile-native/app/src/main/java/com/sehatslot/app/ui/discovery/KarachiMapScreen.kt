package com.sehatslot.app.ui.discovery

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.net.Uri
import android.webkit.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.sehatslot.app.ui.dashboard.SectionBar

private const val MAP = "https://sehatslot.vercel.app/karachi-map"

@SuppressLint("SetJavaScriptEnabled")
@Composable
internal fun KarachiMapScreen(back:()->Unit) {
    androidx.activity.compose.BackHandler(onBack=back)
    var error by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    Scaffold(topBar={ SectionBar("Karachi map",back) }) { padding ->
        Box(Modifier.fillMaxSize().padding(padding).imePadding()) {
            if(error) {
                Column(Modifier.align(Alignment.Center).padding(24.dp)) {
                    Text("Map unavailable. Check your connection and try again.")
                    Button(onClick={ loading=true; error=false }) { Text("Retry") }
                }
            } else {
                AndroidView(modifier=Modifier.fillMaxSize(),factory={ context ->
                    WebView(context).apply {
                        settings.apply {
                            javaScriptEnabled=true
                            allowFileAccess=false
                            allowContentAccess=false
                            setGeolocationEnabled(false)
                            mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW
                            userAgentString += " SehatSlot-Android/24"
                        }
                        CookieManager.getInstance().setAcceptThirdPartyCookies(this,false)
                        webViewClient=object:WebViewClient() {
                            override fun shouldOverrideUrlLoading(view:WebView, request:WebResourceRequest):Boolean {
                                val url=request.url
                                if(url.toString()==MAP) return false
                                if(request.hasGesture() && request.isForMainFrame && url.scheme=="https" &&
                                    url.host=="www.openstreetmap.org") {
                                    runCatching { context.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW,url)) }
                                }
                                return true
                            }
                            override fun onPageStarted(view:WebView,url:String,icon:Bitmap?) { loading=true }
                            override fun onPageFinished(view:WebView,url:String) { loading=false }
                            override fun onReceivedError(view:WebView,request:WebResourceRequest,e:WebResourceError) {
                                if(request.isForMainFrame) error=true
                            }
                            override fun onReceivedHttpError(view:WebView,request:WebResourceRequest,response:WebResourceResponse) {
                                if(request.isForMainFrame) error=true
                            }
                        }
                        loadUrl(MAP)
                    }
                }, onRelease={ it.stopLoading(); it.destroy() }, update={})
                if(loading) LinearProgressIndicator(Modifier.fillMaxWidth())
            }
        }
    }
}
