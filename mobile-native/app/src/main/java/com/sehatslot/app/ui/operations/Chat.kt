package com.sehatslot.app.ui.operations

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.sehatslot.app.di.ServiceLocator
import kotlinx.coroutines.*
import kotlinx.serialization.json.*
import retrofit2.http.*

@Composable
internal fun Chat(path:String,api:OperationsApi,open:(String)->Unit,close:()->Unit) {
    val list=path.endsWith("/chats")
    val mine=path.substringBefore("/")
    val peer=if(mine=="patient") "doctor" else "patient"
    var result by remember(path){mutableStateOf<JsonObject?>(null)}
    var error by remember(path){mutableStateOf("")}
    var draft by remember(path){mutableStateOf("")}
    var sending by remember(path){mutableStateOf(false)}
    var request by remember(path){mutableStateOf(java.util.UUID.randomUUID().toString())}
    var version by remember(path){mutableIntStateOf(0)}
    val scope=rememberCoroutineScope()
    val lifecycle=androidx.compose.ui.platform.LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(path,version){
        while(isActive){
            if(lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) {
                try {result=api.read(path); error=""}
                catch(e:CancellationException){throw e}
                catch(e:Exception){result=null;error=messageFor(e)}
            }
            delay(if(error.isBlank()) 5000 else 15000)
        }
    }
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(16.dp)) {
        TextButton(close){Text("Back")}
        Text(if(list)"Messages" else result?.get(peer)?.jsonObject?.value("fullName").orEmpty(),style=MaterialTheme.typography.headlineSmall)
        if(error.isNotBlank()) Text(error,color=MaterialTheme.colorScheme.error)
        if(result==null && error.isBlank()) LinearProgressIndicator()
        val rows=result?.rows(if(list)"chats" else "messages").orEmpty()
        if(result!=null && rows.isEmpty()) Text(if(list)"No confirmed appointments" else "No messages yet")
        val scroll=androidx.compose.foundation.lazy.rememberLazyListState()
        LaunchedEffect(rows.size){if(!list && rows.isNotEmpty()) scroll.scrollToItem(rows.lastIndex)}
        LazyColumn(Modifier.weight(1f),state=scroll,verticalArrangement=Arrangement.spacedBy(8.dp)){
            items(rows.size){index->
                val r=rows[index]
                Panel {
                    if(list){
                        TextButton({open(path+"/"+r.value(peer+"Id"))}){ Text(r.value(peer+"Name")+" · "+r.value("unread")+" unread") }
                        Text(r.value("lastMessage"))
                    } else {
                        val outgoing=r.value("senderRole")==mine
                        Text(if(outgoing)"You" else peer,style=MaterialTheme.typography.labelLarge)
                        Text(r.value("body"))
                        Text(r.value("createdAt")+when {
                            !outgoing -> ""
                            r.value("read")=="true" -> " · Read"
                            r.value("deliveredAt").isNotEmpty() -> " · Delivered"
                            else -> " · Sent"
                        },style=MaterialTheme.typography.labelSmall)
                    }
                }
            }
        }
        if(!list && result!=null){
            OutlinedTextField(draft,{draft=it;request=java.util.UUID.randomUUID().toString()},enabled=!sending,label={Text("Message")},maxLines=4,modifier=Modifier.fillMaxWidth())
            Button({
                sending=true
                scope.launch {
                    try {
                        api.post("$path/messages",payload("body" to draft,"requestId" to request))
                        draft=""; version++
                    } catch(e:CancellationException){throw e}
                    catch(e:Exception){error=messageFor(e)}
                    finally {sending=false}
                }
            },enabled=!sending && draft.trim().length in 1..3000){Text(if(sending)"Sending…" else "Send")}
        }
    }
}
