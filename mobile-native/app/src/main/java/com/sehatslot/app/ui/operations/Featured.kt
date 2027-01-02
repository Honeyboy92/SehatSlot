package com.sehatslot.app.ui.operations

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import kotlinx.serialization.json.JsonObject

internal fun registration(raw: String): String? {
    val number = raw.trim().uppercase()
    return number.takeIf { it.matches(Regex("[A-Z0-9][A-Z0-9/-]{1,30}[A-Z0-9]")) && it.any(Char::isDigit) }
}

internal fun decision(checked: Boolean, reason: String): JsonObject? = when {
    checked && reason.isBlank() -> payload("approve" to true, "checked" to true)
    !checked && reason.trim().length in 3..300 -> payload("approve" to false, "reason" to reason.trim())
    else -> null
}

@Composable
internal fun FeaturedDoctor(data: JsonObject, busy: Boolean, submit: Submit) {
    val profile = data["profile"] as? JsonObject
    if (profile == null) {
        Text("Profile unavailable. Tap Refresh to try again.")
        return
    }
    val previous = profile["featureRequest"] as? JsonObject
    Panel {
        Text(profile.value("fullName"), style = MaterialTheme.typography.titleLarge)
        Text(listOf(profile.value("specialization"), profile.value("qualifications")).joinToString(" · "))
        when {
            profile.value("verified") != "true" -> Text("Complete doctor verification before applying.")
            profile.value("featured") == "true" -> Text("Approved for Featured placement. Changes to your name, specialty or qualifications require another review.")
            previous?.value("status") == "pending" -> {
                Text("Under review", style = MaterialTheme.typography.titleMedium)
                Text("PMDC " + previous.value("pmdc"))
                Text("The founder will check your registration. Tap Refresh to check the decision.")
            }
            else -> {
                var number by remember { mutableStateOf(previous?.value("pmdc").orEmpty()) }
                if (previous != null) {
                    Text(if (previous.value("status") == "rejected") "Request rejected" else "New review required",
                        style = MaterialTheme.typography.titleMedium)
                    Text(previous.value("reason"))
                }
                Text("Apply for Featured placement. The founder will manually check your registration against your profile.")
                val valid = registration(number)
                OutlinedTextField(number, { if (it.length <= 32) number = it }, Modifier.fillMaxWidth(),
                    singleLine = true, enabled = !busy, label = { Text("PMDC registration number *") },
                    isError = number.isNotEmpty() && valid == null)
                Text(if (number.isNotEmpty() && valid == null) "Use 3–32 characters including a digit. Only letters, numbers, / and - are allowed."
                    else "Use your PMDC number, never a CNIC. It stays off your public profile.")
                Button(onClick = { valid?.let { submit("doctor/featured", payload("pmdc" to it), false) } },
                    enabled = valid != null && !busy) { Text(if (previous == null) "Request review" else "Apply again") }
            }
        }
    }
}

@Composable
internal fun FeaturedReview(row: JsonObject, busy: Boolean, submit: Submit) {
    val uri = LocalUriHandler.current
    val id = row.value("id").toIntOrNull() ?: return
    var checked by remember(id) { mutableStateOf(false) }
    var reason by remember(id) { mutableStateOf("") }
    val body = decision(checked, reason)
    Panel {
        Text(row.value("name") + " · " + row.value("code"), style = MaterialTheme.typography.titleMedium)
        Text(row.value("specialization") + " · " + row.value("qualifications"))
        Text("PMDC " + row.value("pmdc"))
        Text("Submitted " + row.value("submittedAt").take(10))
        var noBrowser by remember { mutableStateOf(false) }
        OutlinedButton(onClick = {
            try { uri.openUri("https://pmdc.pk/") } catch (_: IllegalArgumentException) { noBrowser = true }
        }) { Text("Open PMDC register") }
        if (noBrowser) Text("Open pmdc.pk in a browser to check this registration.")
        Row {
            Checkbox(checked, { checked = it }, enabled = !busy && reason.isBlank())
            Text("I checked the registration number, licence validity, name and qualifications against this profile.")
        }
        Button(onClick = { if (checked && body != null) submit("admin/featured/$id", body, false) },
            enabled = checked && body != null && !busy) { Text("Approve Featured") }
        OutlinedTextField(reason, { if (it.length <= 300) reason = it }, Modifier.fillMaxWidth(),
            enabled = !busy && !checked, label = { Text("Reason for rejection") },
            supportingText = { Text("Required to reject. Shared with the doctor. 3–300 characters.") })
        OutlinedButton(onClick = { if (!checked && body != null) submit("admin/featured/$id", body, false) },
            enabled = !checked && body != null && !busy) { Text("Reject request") }
    }
}
