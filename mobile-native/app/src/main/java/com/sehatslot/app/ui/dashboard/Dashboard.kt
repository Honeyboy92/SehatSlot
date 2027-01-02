package com.sehatslot.app.ui.dashboard

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import kotlinx.coroutines.launch
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sehatslot.app.R
import com.sehatslot.app.ui.update.UpdateAction

internal data class Tile(val label:String, val icon:ImageVector, val open:()->Unit)
private val ink = Color(0xFF123A36)
private val teal = Color(0xFF087763)

@Composable
internal fun Dashboard(
    name:String, role:String, actions:List<Tile>, primary:Tile,
    settings:()->Unit, logout:()->Unit, extra:@Composable ColumnScope.()->Unit = {}
) {
    val scroll = rememberScrollState()
    val scope = rememberCoroutineScope()
    val large = LocalDensity.current.fontScale > 1.1f || androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp < 340
    Scaffold(containerColor=MaterialTheme.colorScheme.background, bottomBar={
        Surface(color=MaterialTheme.colorScheme.surface, shadowElevation=4.dp) {
            Row(Modifier.fillMaxWidth().navigationBarsPadding().padding(vertical=5.dp),
                verticalAlignment=Alignment.CenterVertically) {
                Dock(Tile("Home", Icons.Filled.Home) { scope.launch { scroll.animateScrollTo(0) } })
                Dock(primary,true)
                Dock(Tile("Settings", Icons.Filled.Settings,settings))
            }
        }
    }) { inset ->
        Column(Modifier.fillMaxSize().padding(inset).verticalScroll(scroll)) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(bottomStart=30.dp,bottomEnd=30.dp))
                .background(Brush.linearGradient(listOf(Color(0xFF073D3A),teal)))
                .drawBehind {
                    val origin = Offset(size.width * .96f, size.height * 1.3f)
                    repeat(3) { ring ->
                        drawCircle(Color.White.copy(alpha=.045f), (88 + 38*ring).dp.toPx(),
                            origin, style=Stroke(width=14.dp.toPx()))
                    }
                }.padding(horizontal=16.dp,vertical=4.dp)) {
                Row(verticalAlignment=Alignment.CenterVertically,modifier=Modifier.fillMaxWidth()) {
                    com.sehatslot.app.ui.theme.PulseLogo(Modifier.size(32.dp))
                    Spacer(Modifier.width(7.dp))
                    Row(Modifier.weight(1f).padding(vertical=8.dp)) {
                        Text("Sehat",color=Color.White,fontSize=18.sp,fontWeight=FontWeight.Bold)
                        Text("Slot",color=Color(0xFFB5F4E1),fontSize=18.sp,fontWeight=FontWeight.Bold)
                    }
                    if(!large) TextButton(onClick=logout) { Text("Log out",color=Color.White) }
                }
                if(large) TextButton(onClick=logout) { Text("Log out",color=Color.White) }
                Row(Modifier.padding(top=6.dp,bottom=20.dp),verticalAlignment=Alignment.CenterVertically) {
                    Box(Modifier.size(52.dp).background(Color(0xFFDAF5EB),CircleShape),contentAlignment=Alignment.Center) {
                        Text(name.trim().split(" ").filter { it.isNotBlank() }.take(2).joinToString("") { it.take(1).uppercase() },
                            color=ink,fontWeight=FontWeight.Bold,fontSize=17.sp)
                    }
                    Spacer(Modifier.width(12.dp))
                    Column {
                        Text(name,color=Color.White,style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.Bold)
                        Text(role,color=Color(0xFFD1F4EA),style=MaterialTheme.typography.bodyMedium)
                    }
                }
            }
            Column(Modifier.align(Alignment.CenterHorizontally).widthIn(max=820.dp).padding(14.dp), verticalArrangement=Arrangement.spacedBy(10.dp)) {
                if(large) {
                    Text("Quick actions",style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.Bold)
                    UpdateAction(fullLabel=true)
                } else Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween) {
                    Text("Quick actions",style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.Bold)
                    UpdateAction(fullLabel=true)
                }
                com.sehatslot.app.ui.theme.AppearanceMenu()
                BoxWithConstraints(Modifier.fillMaxWidth()) {
                    val scale = LocalDensity.current.fontScale.coerceAtLeast(1f)
                    val available = ((maxWidth.value+10)/(110*scale)).toInt().coerceIn(1,4)
                    val count = when {
                        actions.size == 4 -> minOf(2,available)
                        actions.size == 6 -> minOf(3,available)
                        else -> available
                    }
                    Column(verticalArrangement=Arrangement.spacedBy(10.dp)) {
                        val rows = actions.chunked(count).toMutableList()
                        if (count >= 3 && rows.size > 1 && rows.last().size == 1) {
                            val previous = rows.lastIndex - 1
                            rows[previous + 1] = rows[previous].takeLast(1) + rows.last()
                            rows[previous] = rows[previous].dropLast(1)
                        }
                        rows.forEach { group ->
                            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min),horizontalArrangement=Arrangement.spacedBy(10.dp)) {
                                group.forEach { item ->
                                    val tone=MaterialTheme.colorScheme.primary
                                    OutlinedCard(onClick=item.open,modifier=Modifier.weight(1f).fillMaxHeight(),
                                        shape=RoundedCornerShape(18.dp),colors=CardDefaults.outlinedCardColors(containerColor=MaterialTheme.colorScheme.surface),border=BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)) {
                                        Column(Modifier.fillMaxWidth().heightIn(min=102.dp).padding(horizontal=3.dp,vertical=10.dp),
                                            horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.Center) {
                                            Box(Modifier.size(44.dp).background(tone.copy(alpha=.10f),CircleShape),contentAlignment=Alignment.Center) {
                                                Icon(item.icon,null,Modifier.size(25.dp),tint=tone)
                                            }
                                            Spacer(Modifier.height(8.dp))
                                            Text(item.label,color=MaterialTheme.colorScheme.onSurface,fontWeight=FontWeight.SemiBold,textAlign=TextAlign.Center,
                                                fontSize=14.sp,lineHeight=19.sp)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                extra()

            }
        }
    }
}

@Composable
private fun RowScope.Dock(item:Tile, raised:Boolean=false) {
    Column(Modifier.weight(1f).clip(RoundedCornerShape(14.dp)).clickable(onClick=item.open).heightIn(min=56.dp),
        horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.Center) {
        Box(Modifier.size(if(raised) 42.dp else 30.dp).background(if(raised) teal else Color.Transparent,CircleShape),
            contentAlignment=Alignment.Center) {
            Icon(item.icon,null,tint=if(raised) Color.White else MaterialTheme.colorScheme.onSurface)
        }
        Text(item.label,color=MaterialTheme.colorScheme.onSurface,style=MaterialTheme.typography.labelMedium,textAlign=TextAlign.Center)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SectionBar(title:String, home:()->Unit) {
    TopAppBar(title={ Text(title, fontWeight=FontWeight.Bold) },
        navigationIcon={ TextButton(onClick=home) { Icon(Icons.Filled.Home,null); Text(" Home") } })
}
