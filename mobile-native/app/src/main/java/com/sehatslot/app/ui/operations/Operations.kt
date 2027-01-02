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

interface OperationsApi {
    @Multipart @POST("patient/subscriptions")
    suspend fun purchase(@Part plan: okhttp3.MultipartBody.Part,@Part method: okhttp3.MultipartBody.Part,
        @Part reference: okhttp3.MultipartBody.Part,@Part receipt: okhttp3.MultipartBody.Part): JsonObject
    @GET suspend fun read(@Url path: String): JsonObject
    @POST suspend fun post(@Url path: String, @Body data: JsonObject): JsonObject
    @PUT suspend fun put(@Url path: String, @Body data: JsonObject): JsonObject
}

internal fun JsonObject.value(name: String) = (get(name) as? JsonPrimitive)?.contentOrNull.orEmpty()
internal fun JsonObject.rows(name: String) = (get(name) as? JsonArray)?.map { it.jsonObject }.orEmpty()
internal fun payload(vararg entries: Pair<String, Any>) = buildJsonObject {
    for ((k,v) in entries) when(v) {
        is Boolean -> put(k,v)
        is Number -> put(k,v)
        else -> put(k,v.toString())
    }
}
internal typealias Submit = (String,JsonObject,Boolean) -> Unit

@Composable
internal fun Input(label: String, value: String, set: (String)->Unit) {
    OutlinedTextField(value,set,label={Text(label)},modifier=Modifier.fillMaxWidth(),
        visualTransformation=if(label=="Password") androidx.compose.ui.text.input.PasswordVisualTransformation()
            else androidx.compose.ui.text.input.VisualTransformation.None)
}
@Composable
internal fun Panel(content: @Composable ColumnScope.()->Unit) {
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp),content=content)
    }
}
@Composable
fun Operations(start: String, title: String, deskSection: String = "", back: ()->Unit) {
    val context=LocalContext.current
    val api=remember { ServiceLocator.operations(context) }
    val stack=remember { mutableStateListOf(start) }
    val path=stack.last()
    val scope=rememberCoroutineScope()
    var data by remember(path) { mutableStateOf<JsonObject?>(null) }
    var error by remember(path) { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var revision by remember { mutableIntStateOf(0) }
    val close: ()->Unit = { if(!busy) { if(stack.size>1) stack.removeAt(stack.lastIndex) else back() } }
    androidx.activity.compose.BackHandler(enabled=stack.size>1 || busy) { close() }
    val open: (String)->Unit = { if(!busy && it!=path) stack.add(it) }
    val submit: Submit = { url,body,put ->
        if(!busy) {
            error=""
            busy=true
            scope.launch {
                try {
                    if(put) api.put(url,body) else api.post(url,body)
                    data=null
                    revision++
                } catch(e:CancellationException) { throw e }
                catch(e:Exception) { error=messageFor(e) }
                finally { busy=false }
            }
        }
    }
    LaunchedEffect(path,revision) {
        error=""
        if(path.contains("/chats")) return@LaunchedEffect
        try { data=api.read(path) }
        catch(e:CancellationException) { throw e }
        catch(e:Exception) { error=messageFor(e) }
    }
    if(path.contains("/chats")){
        Chat(path,api,open,close)
        return
    }
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(horizontal=16.dp)) {
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween) {
            TextButton(onClick=close,enabled=!busy){Text(if(stack.size==1 && start in listOf("refund-team/refunds") && deskSection.isBlank()) "Log out" else "Back")}
            if(stack.size==1 && start in listOf("refund-team/refunds") && deskSection.isBlank())
                com.sehatslot.app.ui.update.UpdateAction(fullLabel=true)
            TextButton(enabled=!busy,onClick={ data=null; revision++ }) { Text("Refresh") }
        }
        Text(title,style=MaterialTheme.typography.headlineSmall)
        if(busy || (data==null && error.isEmpty())) LinearProgressIndicator(Modifier.fillMaxWidth())
        if(error.isNotEmpty()) Text(error,color=MaterialTheme.colorScheme.error)
        data?.let { result ->
            key(path,revision) {
                LazyColumn(verticalArrangement=Arrangement.spacedBy(12.dp),contentPadding=PaddingValues(vertical=12.dp)) {
                    if (path == "admin/featured") {
                        val requests = result.rows("requests")
                        if (requests.isEmpty()) item { Text("No pending Featured requests.") }
                        items(requests.size, key = { requests[it].value("id") }) { i ->
                            FeaturedReview(requests[i], busy, submit)
                        }
                    } else item {
                        Column(verticalArrangement=Arrangement.spacedBy(12.dp)) {
                            when(path) {
                                "doctor/profile" -> FeaturedDoctor(result,busy,submit)
                                "hospital/desk" -> Desk(result,submit,deskSection)
                                "patient/subscriptions" -> Membership(api,result,open)
                                "staff/reports" -> Finance(result,open)
                                "refund-team/refunds" -> RefundDesk(result,submit)
                                else -> if(path.contains("/complaints")) Support(path,result,open,submit) else Admin(path,result,open,submit)
                            }
                        }
                    }
                }
            }
        }
    }
}
internal fun messageFor(e:Exception):String = when(e) {
    is retrofit2.HttpException -> when(e.code()) {
        401 -> "Session expired. Sign in again."
        403 -> "Access denied. Check your assignment."
        409 -> "Already processed or changed. Refresh before continuing."
        400,422 -> "Check your entries and try again."
        else -> "Request failed (${e.code()}). Refresh to check the current status."
    }
    else -> "Connection interrupted. Refresh to check the current status."
}
@Composable
internal fun Desk(d:JsonObject,submit:Submit,section:String) {
    val staff=d.value("manageStaff")=="true"
    val schedules=d.value("manageSchedule")=="true"
    fun send(vararg pairs:Pair<String,Any>)=submit("hospital/desk",payload(*pairs),false)
    Text(d.value("name"),style=MaterialTheme.typography.titleLarge)
    if(section=="contact") Panel {
        var phone by remember {mutableStateOf(d.value("phone"))}
        var address by remember {mutableStateOf(d.value("address"))}
        if(staff) {
            Input("Phone",phone){phone=it}
            Input("Address",address){address=it}
            Button({send("kind" to "contact","phone" to phone,"address" to address)}){Text("Save contact details")}
        } else Text(listOf(address,phone).joinToString(" "))
    }
    if(section=="visits") Panel {
        Text("Visits · last 30 days",style=MaterialTheme.typography.titleMedium)
        if(d.rows("report").isEmpty()) Text("No visits")
        d.rows("report").forEach { Text(it.value("status")+" · "+it.value("visits")) }
    }
    if(section=="staff") Panel {
        Text("Hospital staff",style=MaterialTheme.typography.titleMedium)
        if(d.rows("staff").isEmpty()) Text("No staff assigned")
        d.rows("staff").forEach { row ->
            Text(row.value("name")+" · "+row.value("role"))
            if(staff && row.value("role")=="receptionist") {
                TextButton({send("kind" to "removeReceptionist","id" to row.value("id").toInt())}) {Text("Remove assignment")}
            }
        }
        if(staff) {
            var email by remember {mutableStateOf("")}
            var fullName by remember {mutableStateOf("")}
            var account by remember {mutableStateOf("")}
            var password by remember {mutableStateOf("")}
            Text("New receptionist for this hospital")
            Input("Full name",fullName){fullName=it}
            Input("Receptionist email",account){account=it}
            Input("Password",password){password=it}
            Text("Use at least 12 characters")
            Button(onClick={
                send("kind" to "createReceptionist","fullName" to fullName.trim(),"email" to account.trim(),"password" to password)
                password=""
            }, enabled=fullName.trim().length>=2 && account.contains("@") && password.length>=12){Text("Create receptionist")}
            Input("Verified doctor email",email){email=it}
            Button({send("kind" to "attach","email" to email)}){Text("Assign doctor")}
        }
    }
    if(section!="schedules") return
    Text("Weekly schedules",style=MaterialTheme.typography.titleMedium)
    if(d.rows("schedules").isEmpty()) Text("No weekly schedules")
    d.rows("schedules").forEach { row ->
        Panel {
            val day=listOf("Sun","Mon","Tue","Wed","Thu","Fri","Sat")[row.value("weekday").toInt()]
            val active=row.value("active")=="true"
            Text(row.value("doctor")+" · "+day+" "+row.value("start")+" – "+row.value("finish"))
            Text(if(active) "Active" else "Paused")
            if(schedules) OutlinedButton({send("kind" to "schedule","id" to row.value("id").toInt(),"active" to !active)}) {
                Text(if(active) "Pause new bookings" else "Resume bookings")
            }
        }
    }
}
