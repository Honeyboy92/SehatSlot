package com.sehatslot.app.ui.auth

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp

@Composable
fun LoginScreen(vm: AuthViewModel, onRegister: () -> Unit) {
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var code by remember(email) { mutableStateOf("") }
    var challenged by remember(email) { mutableStateOf(false) }
    var showPassword by remember { mutableStateOf(false) }
    val ui by vm.ui.collectAsState()

    Column(
        Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        androidx.compose.foundation.Image(androidx.compose.ui.res.painterResource(com.sehatslot.app.R.drawable.brand),null,Modifier.size(56.dp))
        val dark = MaterialTheme.colorScheme.background.let { it.red + it.green + it.blue < 1.5f }
        Text(androidx.compose.ui.text.buildAnnotatedString {
            append("Sehat")
            pushStyle(androidx.compose.ui.text.SpanStyle(color = androidx.compose.ui.graphics.Color(if (dark) 0xFFB4E6C6 else 0xFF0F7D6B)))
            append("Slot")
            pop()
        }, style = MaterialTheme.typography.headlineMedium, fontWeight = androidx.compose.ui.text.font.FontWeight.ExtraBold,
            color = androidx.compose.ui.graphics.Color(if (dark) 0xFFFFFFFF else 0xFF0B201C))
        Spacer(Modifier.height(4.dp))
        Text("Log in to your account", style = MaterialTheme.typography.bodyMedium)
        Spacer(Modifier.height(32.dp))

        OutlinedTextField(
            value = email, onValueChange = { email = it }, label = { Text("Email") },
            singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(
            value = password, onValueChange = { password = it }, label = { Text("Password") },
            singleLine = true, visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
            trailingIcon = {
                TextButton(onClick = { showPassword = !showPassword }) { Text(if (showPassword) "Hide" else "Show") }
            },
            modifier = Modifier.fillMaxWidth(),
        )

        LaunchedEffect(ui.error) { if (ui.error?.contains("8-digit") == true) challenged = true }
        if (challenged) OutlinedTextField(value = code, onValueChange = { code = it.filter(Char::isDigit).take(8) },
            label = { Text("Email verification code") }, singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.fillMaxWidth())
        if (ui.error != null) {
            Spacer(Modifier.height(12.dp))
            Text(ui.error!!, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
        }

        Spacer(Modifier.height(20.dp))
        Button(
            onClick = { vm.login(email, password, code) },
            enabled = !ui.loading,
            modifier = Modifier.fillMaxWidth().height(48.dp),
        ) {
            if (ui.loading) CircularProgressIndicator(Modifier.size(20.dp), color = MaterialTheme.colorScheme.onPrimary, strokeWidth = 2.dp)
            else Text("Log in")
        }

        Spacer(Modifier.height(16.dp))
        TextButton(onClick = onRegister) { Text("New here? Create a patient or doctor account") }
        com.sehatslot.app.ui.update.UpdateAction(fullLabel = true)
    }
}
