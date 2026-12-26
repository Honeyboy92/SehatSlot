package com.sehatslot.app

import android.Manifest
import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.sehatslot.app.di.ServiceLocator
import com.sehatslot.app.ui.operations.payload
import com.sehatslot.app.ui.operations.value
import kotlinx.coroutines.*

private const val CHANNEL="private_messages"
private fun allowed(context:Context) = Build.VERSION.SDK_INT<33 ||
    context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED

private suspend fun registerDevice(context: Context,token: String) {
    if(!allowed(context)) return
    try {
        withTimeout(7500) {
            ServiceLocator.operations(context).post("chat-push/device",payload("token" to token))
        }
    } catch(e:TimeoutCancellationException) { return }
      catch(e:CancellationException) {throw e}
      catch(_:Exception) { /* retry on next session restore */ }
}

@Composable
fun ChatAlerts(userId:Int,role:String) {
    val context=LocalContext.current.applicationContext
    if(role !in setOf("patient","doctor") || FirebaseApp.getApps(context).isEmpty()) return
    val scope=rememberCoroutineScope()
    fun register() {
        FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
            scope.launch {registerDevice(context,token)}
        }
    }
    val permission=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()){ if(it) register() }
    LaunchedEffect(userId,role) {
        if(allowed(context)) register()
        else if(Build.VERSION.SDK_INT>=33) permission.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
}

class ChatMessagingService: FirebaseMessagingService() {
    override fun onNewToken(token:String) {
        runBlocking { registerDevice(applicationContext,token) }
    }
    override fun onMessageReceived(message:RemoteMessage) {
        val id=message.data["messageId"]?.toIntOrNull()?:return
        if(!allowed(this) || id<=0) return
        try {
            val manager=getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel(CHANNEL,"Private messages",NotificationManager.IMPORTANCE_DEFAULT))
            if(!NotificationManagerCompat.from(this).areNotificationsEnabled() ||
                manager.getNotificationChannel(CHANNEL).importance==NotificationManager.IMPORTANCE_NONE) return
            val receipt=runBlocking { withTimeout(7000) {
                ServiceLocator.operations(applicationContext).post("chat-push/received",payload("messageId" to id))
            }}
            if(receipt.value("display")!="true") return
            val open=PendingIntent.getActivity(this,0,Intent(this,MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            manager.notify("chat",id,NotificationCompat.Builder(this,CHANNEL)
                .setSmallIcon(android.R.drawable.ic_dialog_email)
                .setContentTitle("SehatSlot")
                .setContentText("Open the app to view your new message.")
                .setVisibility(NotificationCompat.VISIBILITY_SECRET)
                .setContentIntent(open).setAutoCancel(true).build())
        } catch(_:Exception) { /* Inbox remains available after reconnect. */ }
    }
}
