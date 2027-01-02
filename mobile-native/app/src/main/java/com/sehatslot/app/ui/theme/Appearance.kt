package com.sehatslot.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext

private enum class Mode { System, Light, Dark }
private val LocalMode = compositionLocalOf { Mode.System }
private val LocalSelect = staticCompositionLocalOf<(Mode) -> Unit> { {} }

@Composable
fun Appearance(content: @Composable () -> Unit) {
    val preferences = LocalContext.current.getSharedPreferences("appearance", 0)
    var mode by remember {
        mutableStateOf(Mode.values().firstOrNull { it.name == preferences.getString("mode", null) } ?: Mode.System)
    }
    val dark = if (mode == Mode.System) isSystemInDarkTheme() else mode == Mode.Dark
    CompositionLocalProvider(LocalMode provides mode, LocalSelect provides { selected ->
        preferences.edit().putString("mode", selected.name).apply()
        mode = selected
    }) { SehatSlotTheme(useDarkTheme = dark, content = content) }
}

@Composable
fun AppearanceMenu() {
    val mode = LocalMode.current
    val select = LocalSelect.current
    var expanded by remember { mutableStateOf(false) }
    androidx.compose.foundation.layout.Box {
        TextButton(onClick = { expanded = true }) { Text("Theme · ${mode.name}") }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            Mode.values().forEach { item ->
                DropdownMenuItem(text = { Text(item.name) }, onClick = {
                    expanded = false
                    select(item)
                })
            }
        }
    }
}
