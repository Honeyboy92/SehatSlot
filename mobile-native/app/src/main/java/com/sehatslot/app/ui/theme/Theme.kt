package com.sehatslot.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

// SehatSlot brand - green and white, matching the existing website/app (never blue/navy).
val SehatGreen600 = Color(0xFF148476)
val SehatGreen700 = Color(0xFF087763)
val SehatGreen800 = Color(0xFF166534)
val SehatGreen50 = Color(0xFFE1F5F0)

private val LightColors = lightColorScheme(
    primary = SehatGreen700,
    onPrimary = Color.White,
    secondary = SehatGreen600,
    background = Color.White,
    surface = Color.White,
    primaryContainer = SehatGreen50,
    onPrimaryContainer = Color(0xFF123A36),
    surfaceVariant = Color(0xFFF1F7F5),
    onSurfaceVariant = Color(0xFF405B56),
    secondaryContainer = Color(0xFFD6F3EB),
    onSecondaryContainer = Color(0xFF103C35),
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
