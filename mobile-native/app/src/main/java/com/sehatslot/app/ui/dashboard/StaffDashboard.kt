package com.sehatslot.app.ui.dashboard

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.runtime.*
import androidx.compose.ui.graphics.vector.ImageVector

internal data class Tool(val route:String,val label:String,val icon:ImageVector)

internal fun toolsFor(role:String) = with(Icons.Filled) {
    when(role) {
        "doctor" -> listOf(Tool("today","Today",DateRange),Tool("history","History",List),
            Tool("schedule","Schedule",Edit),Tool("patients","Patients",Search),
            Tool("doctor/profile","Featured",Star),Tool("doctor/chats","Messages",Email),Tool("profile","My profile",Person))
        "receptionist" -> listOf(Tool("board","Live queue",List),Tool("scan","Scan QR",CheckCircle),
            Tool("manual","Enter token",Edit),Tool("walk","Walk-in",Add))
        "accountant" -> listOf(Tool("payments","Payments",CheckCircle),Tool("plans","Subscriptions",Star),
            Tool("refunds","Refunds",Refresh),Tool("reports","Reports",List),Tool("staff/reports","Ledger",DateRange))
        "hospital_admin" -> listOf(Tool("visits","Visits",List),Tool("staff","Staff",Person),
            Tool("schedules","Schedules",DateRange),Tool("contact","Hospital info",Home))
        "founder" -> listOf(Tool("admin/stats","Overview",List),Tool("admin/users?role=patient","Patients",Person),
            Tool("admin/doctors","Doctors",CheckCircle),Tool("admin/featured","Featured requests",Star),Tool("admin/hospitals","Hospitals",Home),
            Tool("hospital/managers","Managers",AccountCircle),Tool("admin/users?role=accountant","Accountants",Star),
            Tool("refund-team/complaints","Support",Email),Tool("refund-team/refunds","Refunds",Refresh),
            Tool("admin/audit","Audit history",DateRange),Tool("admin/settings","System settings",Settings))
        else -> emptyList()
    }
}

@Composable
internal fun StaffDashboard(role:String,name:String,settings:()->Unit,logout:()->Unit,select:(String)->Unit) {
    val tiles = toolsFor(role).map { tool -> Tile(tool.label,tool.icon) { select(tool.route) } }
    val map = Tile("Karachi map",Icons.Filled.LocationOn) { select("karachi-map") }
    val title = when(role) {
        "hospital_admin" -> "Hospital Admin"
        else -> role.replaceFirstChar { it.uppercase() }
    }
    Dashboard(name,title,tiles + map,tiles[if(role=="receptionist") 1 else 0],settings,logout)
}
