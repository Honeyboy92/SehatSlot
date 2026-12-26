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

internal fun exportRows(records:List<JsonObject>):String {
    val fields=listOf("type","id","at","amount","status")
    return fields.joinToString(",")+"\r\n"+records.joinToString("\r\n"){ row ->
        fields.joinToString(","){field->
            val value=row.value(field)
            when {
                field=="amount" && value.toLongOrNull()!=null -> value
                else -> value.filter { it.isLetterOrDigit() || it in ".:_-" }.trimStart('-')
            }
        }
    }
}
@Composable
internal fun Finance(d:JsonObject,open:(String)->Unit) {
    val rows=d.rows("transactions")
    val context=LocalContext.current
    var notice by remember { mutableStateOf("") }
    val scope=rememberCoroutineScope()
    val export=androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.CreateDocument("text/csv")
    ){uri-> if(uri!=null) scope.launch {
        notice=try {
            withContext(Dispatchers.IO) {
                checkNotNull(context.contentResolver.openOutputStream(uri,"wt")).bufferedWriter().use {it.write(exportRows(rows))}
            }
            "Export saved"
        } catch(e:java.io.IOException) {"Unable to save file"}
          catch(e:SecurityException) {"Permission denied"}
          catch(e:IllegalStateException) {"Unable to save file"}
    }}
    val summary=d["summary"]?.jsonObject
    fun amount(key:String)=summary?.value(key)?.toLongOrNull()?:0L
    Panel {
        Text("Net revenue · PKR "+(amount("appointmentRevenue")+amount("subscriptionRevenue")-amount("refundsPaid")),style=MaterialTheme.typography.titleMedium)
        Text("Pending refunds · PKR "+amount("refundsPending"))
        OutlinedButton({open("refund-team/refunds")}){ Text("Refund desk · permission required") }
        Button({export.launch("transactions.csv")},enabled=rows.isNotEmpty()){Text("Export latest ${rows.size} rows")}
        Text("CSV excludes patient names and payment references. Latest 500 entries maximum.")
        if(notice.isNotBlank()) Text(notice)
    }
    if(rows.isEmpty()) Text("No transactions")
    rows.forEach {r->Panel {
        Text(r.value("type")+" #"+r.value("id")+" · PKR "+r.value("amount"))
        Text(r.value("at")+" · "+r.value("status"))
    }}
}
@Composable
internal fun RefundDesk(d:JsonObject,submit:Submit) {
    if(d.rows("refunds").isEmpty()) Text("No refunds")
    d.rows("refunds").forEach {r->Panel {
        val id=r.value("id")
        val status=r.value("status")
        var ref by remember {mutableStateOf("")}
        var checked by remember {mutableStateOf(false)}
        Text("#"+id+" · "+r.value("patientName")+" · PKR "+r.value("refundAmount"))
        Text(status+" · "+r.value("kindLabel"))
        val action=when(status){
            "pending" -> "approve"
            "approved" -> "start_processing"
            "processing" -> "mark_processed"
            else -> ""
        }
        if(action.isNotEmpty()) {
            if(status=="approved") {
                Text(r.value("payoutMethod")+" · "+r.value("payoutTitle")+" · "+r.value("payoutAccount"))
                Input("Existing transfer reference",ref){ref=it}
            }
            if(status=="processing") Text("Verify against statement · "+r.value("refundReference"))
            Row(verticalAlignment=androidx.compose.ui.Alignment.CenterVertically) {
                Checkbox(checked,{checked=it})
                Text(when(status){
                    "pending" -> "Approve only. No transfer is made."
                    "approved" -> "I already sent this amount once outside the app."
                    else -> "I verified the completed transfer in the statement."
                })
            }
            Button({
                submit("refund-team/refunds/"+id+"/action",buildJsonObject {
                    put("action",action)
                    if(status=="approved") put("payoutReference",ref.trim())
                    if(status=="processing") put("payoutVerified",true)
                },false)
            },enabled=checked && (status!="approved" || ref.trim().length>=4)){
                Text(when(status){"pending"->"Approve"; "approved"->"Record transfer"; else->"Confirm settlement"})
            }
        }
    }}
}
