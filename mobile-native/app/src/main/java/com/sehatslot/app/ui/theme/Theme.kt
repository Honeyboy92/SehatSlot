package com.sehatslot.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import com.sehatslot.app.R

val SehatGreen600 = Color(0xFF0E7966)
val SehatGreen700 = Color(0xFF095C50)
val SehatGreen800 = Color(0xFF095C50)
val SehatGreen50 = Color(0xFFE1F5F0)

private val LightColors = lightColorScheme(
    primary = SehatGreen700,
    onPrimary = Color.White,
    secondary = SehatGreen600,
    background = Color(0xFFF4F9F7),
    onBackground = Color(0xFF102E29),
    onSurface = Color(0xFF102E29),
    surfaceContainerLow = Color.White,
    surfaceContainer = Color(0xFFE8F4F0),
    outline = Color(0xFF627D76),
    outlineVariant = Color(0xFFD2E5DF),
    surface = Color.White,
    primaryContainer = SehatGreen50,
    onPrimaryContainer = Color(0xFF123A36),
    surfaceVariant = Color(0xFFF1F7F5),
    onSurfaceVariant = Color(0xFF405B56),
    secondaryContainer = Color(0xFFD6F3EB),
    onSecondaryContainer = Color(0xFF103C35),
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFF80E0C9),
    onPrimary = Color(0xFF00382F),
    secondary = Color(0xFFA5D9CE),
    background = Color(0xFF0C1917),
    surface = Color(0xFF11221F),
    surfaceVariant = Color(0xFF263D38),
    surfaceContainer = Color(0xFF1B302B),
    surfaceContainerLow = Color(0xFF162A25),
    onSurface = Color(0xFFE8F7F3),
    onBackground = Color(0xFFE8F7F3),
    onSurfaceVariant = Color(0xFFB9D1CA),
    primaryContainer = Color(0xFF094D41),
    onPrimaryContainer = Color(0xFFD6FFF3),
    secondaryContainer = Color(0xFF234D44),
    onSecondaryContainer = Color(0xFFD7F6EF),
    outlineVariant = Color(0xFF35534B),
)

private val family = FontFamily(Font(R.font.syne))
private val defaults = Typography()
private val type = Typography(
    displayLarge = defaults.displayLarge.copy(fontFamily = family),
    displayMedium = defaults.displayMedium.copy(fontFamily = family),
    displaySmall = defaults.displaySmall.copy(fontFamily = family),
    headlineLarge = defaults.headlineLarge.copy(fontFamily = family),
    headlineMedium = defaults.headlineMedium.copy(fontFamily = family),
    headlineSmall = defaults.headlineSmall.copy(fontFamily = family),
    titleLarge = defaults.titleLarge.copy(fontFamily = family),
    titleMedium = defaults.titleMedium.copy(fontFamily = family),
    titleSmall = defaults.titleSmall.copy(fontFamily = family),
    bodyLarge = defaults.bodyLarge,
    bodyMedium = defaults.bodyMedium,
    bodySmall = defaults.bodySmall,
    labelLarge = defaults.labelLarge,
    labelMedium = defaults.labelMedium,
    labelSmall = defaults.labelSmall,
)

@Composable
fun SehatSlotTheme(useDarkTheme: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val control = RoundedCornerShape(8.dp)
    val card = RoundedCornerShape(16.dp)
    MaterialTheme(
        colorScheme = if (useDarkTheme) DarkColors else LightColors,
        typography = type,
        shapes = Shapes(control, control, card, card, card),
        content = content
    )
}
