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

import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.MediaType.Companion.toMediaType

@Composable
internal fun Membership(api:OperationsApi,d:JsonObject,open:(String)->Unit) {
    var plans by remember {mutableStateOf<List<JsonObject>?>(null)}
    var methods by remember {mutableStateOf<List<JsonObject>?>(null)}
    var plan by remember {mutableIntStateOf(0)}
    var method by remember {mutableIntStateOf(0)}
    var ref by remember {mutableStateOf("")}
    var receipt by remember {mutableStateOf<android.net.Uri?>(null)}
    var progress by remember {mutableStateOf(false)}
    var done by remember {mutableStateOf(false)}
    var error by remember {mutableStateOf("")}
    val picker=androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.GetContent()){receipt=it}
    val scope=rememberCoroutineScope()
    val context=LocalContext.current
    LaunchedEffect(Unit){
        try {
            plans=api.read("public/plans").rows("plans")
            methods=api.read("patient/payment-methods").rows("methods")
        } catch(e:CancellationException){throw e}
        catch(e:Exception){error=messageFor(e)}
    }
    val history=d.rows("subscriptions")
    if(history.isEmpty()) Text("No memberships yet")
    history.forEach {r->Panel {
        Text(r.value("plan")+" · "+r.value("status"))
        Text("PKR "+r.value("amount")+" · "+r.value("discountPercent")+"% discount")
        if(r.value("endsAt").isNotBlank()) Text("Expiry · "+r.value("endsAt"))
    }}
    TextButton({open("patient/complaints")}){Text("Membership support")}
    if(error.isNotBlank()) Text(error,color=MaterialTheme.colorScheme.error)
    if(done || history.any {it.value("status")=="pending"}) {
        Text("Payment awaiting verification. Refresh to check status.")
        return
    }
    if(methods==null && error.isEmpty()) LinearProgressIndicator()
    if(methods?.isEmpty()==true || plans?.isEmpty()==true) Text("Purchases currently unavailable")
    plans.orEmpty().forEach {r->
        val id=r.value("id").toInt()
        Panel {
            Text(r.value("name")+" · PKR "+r.value("price"),style=MaterialTheme.typography.titleMedium)
            Text(r.value("discountPercent")+"% off · "+r.value("durationDays")+" days")
            r["benefits"]?.jsonArray?.forEach {Text(it.jsonPrimitive.content)}
            OutlinedButton({plan=id},enabled=!progress){Text(if(plan==id)"Selected" else "Select plan")}
        }
    }
    if(plan==0) return
    methods.orEmpty().forEach {r->
        val id=r.value("id").toInt()
        Panel {
            OutlinedButton({method=id},enabled=!progress){Text(r.value("name")+if(id==method)" · Selected" else "")}
            if(id==method) {
                Text(r.value("accountTitle")+" · "+r.value("accountNumber"))
                Text(r.value("instructions"))
            }
        }
    }
    if(method==0) return
    Text("After paying the displayed plan price, submit proof for verification.")
    Input("Payment reference",ref){ref=it}
    OutlinedButton({picker.launch("image/*")},enabled=!progress){Text(if(receipt==null)"Choose screenshot" else "Replace screenshot")}
    Button({
        progress=true
        scope.launch {
            try {
                val file=withContext(Dispatchers.IO){
                    val resolver=context.contentResolver
                    val uri=checkNotNull(receipt)
                    val mime=resolver.getType(uri).orEmpty()
                    require(mime in listOf("image/jpeg","image/png","image/webp"))
                    val bytes=java.io.ByteArrayOutputStream()
                    checkNotNull(resolver.openInputStream(uri)).use { stream ->
                        val buf=ByteArray(8192)
                        while(true) {
                            val count=stream.read(buf)
                            if(count<0) break
                            require(bytes.size()+count<=4194304)
                            bytes.write(buf,0,count)
                        }
                    }
                    okhttp3.MultipartBody.Part.createFormData("screenshot","receipt."+mime.substringAfter('/'),bytes.toByteArray().toRequestBody(mime.toMediaType()))
                }
                fun part(k:String,v:String)=okhttp3.MultipartBody.Part.createFormData(k,v)
                api.purchase(part("planId",plan.toString()),part("methodId",method.toString()),part("reference",ref.trim()),file)
                done=true
            } catch(e:CancellationException){throw e}
            catch(e:IllegalArgumentException){error="Select a JPG, PNG or WebP up to 4 MB."}
            catch(e:Exception){error=messageFor(e)}
            finally {progress=false}
        }
    },enabled=!progress && receipt!=null && ref.trim().length in 4..60){Text(if(progress)"Submitting…" else "Submit for verification")}
}
