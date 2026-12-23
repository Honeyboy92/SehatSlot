package com.sehatslot.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

// SehatSlot brand - green and white, matching the existing website/app (never blue/navy).
val SehatGreen600 = Color(0xFF16A34A)
val SehatGreen700 = Color(0xFF15803D)
val SehatGreen800 = Color(0xFF166534)
val SehatGreen50 = Color(0xFFF0FDF4)

private val LightColors = lightColorScheme(
    primary = SehatGreen700,
    onPrimary = Color.White,
    secondary = SehatGreen600,
    background = Color.White,
    surface = Color.White,
    primaryContainer = SehatGreen50,
)

private val DarkColors = darkColorScheme(
    primary = SehatGreen600,
    onPrimary = Color.White,
    secondary = SehatGreen700,
)

@Composable
fun SehatSlotTheme(useDarkTheme: Boolean = false, content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (useDarkTheme) DarkColors else LightColors,
        content = content,
    )
}
