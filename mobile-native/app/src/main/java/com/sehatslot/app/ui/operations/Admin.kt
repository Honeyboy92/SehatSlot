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
internal fun Admin(path:String,d:JsonObject,open:(String)->Unit,submit:Submit) {
    val menu=mapOf("admin/users?role=patient" to "Patients","admin/doctors" to "Doctors",
        "admin/hospitals" to "Hospitals","hospital/managers" to "Hospital managers",
        "admin/users?role=accountant" to "Accountants","admin/settings" to "System settings",
        "refund-team/complaints" to "Support","refund-team/refunds" to "Refunds","admin/audit" to "Audit history")
    Text(menu[path]?:"Platform overview",style=MaterialTheme.typography.titleMedium)
    if(path=="admin/stats") {
        Panel { d["totals"]?.jsonObject?.forEach { (k,v)->Text(k.replace(Regex("([A-Z])")," $1")+" · "+v.jsonPrimitive.content) } }
        menu.forEach { (url,label)->OutlinedButton({open(url)},Modifier.fillMaxWidth()){ Text(label) } }
        return
    }
    if(path=="admin/settings"){
        val settings=d["settings"]!!.jsonObject
        var days by remember {mutableStateOf(settings.value("booking_window_days"))}
        var phone by remember {mutableStateOf(settings.value("contact_phone"))}
        Input("Booking window in days",days){days=it}
        Input("Support phone",phone){phone=it}
        Button({submit(path,payload("booking_window_days" to (days.toIntOrNull()?:0),"contact_phone" to phone),true)},enabled=days.toIntOrNull()!=null){Text("Save settings")}
        return
    }
    val managers=path=="hospital/managers"
    val accounts=path.endsWith("accountant")
    if(managers || accounts || path=="admin/hospitals") Panel {
        var expanded by remember {mutableStateOf(false)}
        OutlinedButton({expanded=!expanded}){Text(if(expanded) "Cancel" else "Add record")}
        if(expanded) {
            var name by remember {mutableStateOf("")}
            var email by remember {mutableStateOf("")}
            var password by remember {mutableStateOf("")}
            var hospital by remember {mutableStateOf("")}
            Input("Name",name){name=it}
            if(managers || accounts) {
                Input("Email",email){email=it}
                Input("Password",password){password=it}
                if(managers) Input("Hospital ID",hospital){hospital=it}
                Button({
                    submit(if(managers) path else "admin/accountants",buildJsonObject{
                        put("fullName",name);put("email",email);put("password",password)
                        if(managers){put("hospitalId",hospital.toIntOrNull()?:0);put("manageStaff",false);put("manageSchedule",false)}
                    },false)
                },enabled=password.length>=12 && (!managers || hospital.toIntOrNull()!=null)){Text("Create account")}
            } else {
                Input("Location",hospital){hospital=it}
                Input("Type · private, clinic or government",email){email=it}
                Button({submit(path,payload("name" to name,"location" to hospital,"type" to email),false)}){Text("Add hospital")}
            }
        }
    }
    val collection=when {
        path.contains("users")->"users"
        path=="admin/audit"->"log"
        else->path.substringAfterLast('/')
    }
    val rows=d.rows(collection)
    if(rows.isEmpty()) Text("No matching records")
    rows.forEach {r-> Panel {
        val id=r.value("id")
        Text("#"+id+" · "+listOf("name","fullName","email","location","hospital","specialization","qualifications","action","detail","createdAt","user").map{r.value(it)}.filter{it.isNotBlank()}.joinToString(" · "))
        if(collection=="users" || collection=="doctors") {
            val active=r.value("isActive")=="true"
            OutlinedButton({submit("admin/users/$id/active",payload("active" to !active),false)}){Text(if(active)"Deactivate" else "Activate")}
        }
        if(collection=="doctors"){
            val verified=r.value("verified")=="true"
            Text(if(verified)"Verified" else "Unverified")
            if (r.value("featured") == "true") {
                var confirm by remember(id) { mutableStateOf(false) }
                OutlinedButton({ confirm = true }) { Text("Remove Featured") }
                if (confirm) AlertDialog(onDismissRequest = { confirm = false },
                    title = { Text("Remove Featured placement?") },
                    text = { Text(r.value("fullName") + " will remain a verified doctor.") },
                    confirmButton = { TextButton({ confirm = false; submit("admin/doctors/$id",payload("featured" to false),true) }) { Text("Remove") } },
                    dismissButton = { TextButton({ confirm = false }) { Text("Cancel") } })
            }
            if(!verified) {
                Button({submit("admin/doctors/$id/verify",payload("approve" to true),false)}){Text("Verify doctor")}
                OutlinedButton({submit("admin/doctors/$id/verify",payload("approve" to false),false)}){Text("Reject")}
            }
        }
        if(accounts) {
            val allow=r.value("refundAuthorized")=="true"
            OutlinedButton({submit("admin/accountants/$id/refunds",payload("allow" to !allow),true)}){Text(if(allow)"Revoke payout access" else "Grant payout access")}
        }
        if(managers) {
            val staff=r.value("manageStaff")=="true"
            val schedule=r.value("manageSchedule")=="true"
            fun rights(a:Boolean,b:Boolean)=submit("$path/$id",payload("manageStaff" to a,"manageSchedule" to b),true)
            OutlinedButton({rights(!staff,schedule)}){Text(if(staff)"Revoke staff access" else "Grant staff access")}
            OutlinedButton({rights(staff,!schedule)}){Text(if(schedule)"Revoke schedule access" else "Grant schedule access")}
        }
    }}
}
@Composable
internal fun Support(path:String,d:JsonObject,open:(String)->Unit,submit:Submit) {
    val patient=path.startsWith("patient/")
    var body by remember {mutableStateOf("")}
    if(path.endsWith("/complaints")){
        if(patient) Panel {
            var subject by remember {mutableStateOf("")}
            Input("Subject",subject){subject=it}
            Input("Describe your issue",body){body=it}
            Button({submit(path,payload("subject" to subject,"message" to body,"category" to "other"),false)},enabled=body.trim().length>=10 && subject.trim().length>=4){Text("Create support ticket")}
        }
        if(d.rows("complaints").isEmpty()) Text("No tickets")
        d.rows("complaints").forEach {r->Panel {
            Text(r.value("ticketCode")+" · "+r.value("status"))
            TextButton({open(path+"/"+r.value("id"))}){Text(r.value("subject"))}
        }}
    } else {
        Text(d["complaint"]!!.jsonObject.value("subject"))
        d.rows("messages").forEach {r->Panel {Text(r.value("senderRole")+" · "+r.value("at"));Text(r.value("body"))}}
        Input("Reply",body){body=it}
        Button({submit("$path/messages",if(patient) payload("body" to body) else payload("body" to body,"status" to "in_progress"),false)},enabled=body.trim().length>=2){Text("Send reply")}
        if(!patient) OutlinedButton({submit("$path/messages",payload("body" to body,"status" to "resolved"),false)},enabled=body.trim().length>=2){Text("Reply and resolve")}
    }
}
