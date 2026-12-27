package com.sehatslot.app

import android.os.SystemClock
import android.view.accessibility.AccessibilityNodeInfo
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import com.sehatslot.app.di.ServiceLocator
import com.sehatslot.app.ui.dashboard.StaffDashboard
import com.sehatslot.app.ui.theme.SehatSlotTheme
import com.sehatslot.app.ui.update.LocalUpdates
import com.sehatslot.app.ui.update.UpdateViewModel
import java.util.concurrent.atomic.AtomicReference
import org.junit.Test

class StaffDashboardTest {
    private val inst = InstrumentationRegistry.getInstrumentation()
    private fun find(node: AccessibilityNodeInfo?, label: String): AccessibilityNodeInfo? {
        if (node == null) return null
        if (node.text?.toString() == label && node.isVisibleToUser) return node
        for (i in 0 until node.childCount) find(node.getChild(i), label)?.let { return it }
        return null
    }

    private fun checkRole(role: String, vararg items: Pair<String,String>) {
        val clicked = AtomicReference("")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val updates = UpdateViewModel(ServiceLocator.updateRepository(activity.applicationContext))
                activity.setContent {
                    SehatSlotTheme {
                        CompositionLocalProvider(LocalUpdates provides updates) {
                            StaffDashboard(role, "Sample Staff", { clicked.set("settings") }, { clicked.set("exit") }) {
                                clicked.set(it)
                            }
                        }
                    }
                }
            }
            val ui = inst.uiAutomation
            val deadline = SystemClock.elapsedRealtime() + 15000
            while (find(ui.rootInActiveWindow, "Sample Staff") == null && SystemClock.elapsedRealtime() < deadline) {
                SystemClock.sleep(250)
            }
            val root = ui.rootInActiveWindow
            check(find(root, "⋮") == null)
            check(find(root, "Home") != null)
            for ((label, route) in listOf("Settings" to "settings", "Log out" to "exit", "Karachi map" to "karachi-map") + items) {
                var node = checkNotNull(find(ui.rootInActiveWindow, label)) { "Missing $role action: $label" }
                while (!node.isClickable) node = checkNotNull(node.parent) { "No clickable parent for $label" }
                check(node.performAction(AccessibilityNodeInfo.ACTION_CLICK))
                inst.waitForIdleSync()
                check(clicked.get() == route) { "Incorrect callback: $label" }
            }
        }
    }

    @Test fun doctor() = checkRole("doctor", "Today" to "today", "History" to "history",
        "Schedule" to "schedule", "Patients" to "patients", "Messages" to "doctor/chats", "My profile" to "profile")
    @Test fun reception() = checkRole("receptionist", "Live queue" to "board", "Scan QR" to "scan",
        "Enter token" to "manual", "Walk-in" to "walk")
    @Test fun hospital() = checkRole("hospital_admin", "Visits" to "visits", "Staff" to "staff",
        "Schedules" to "schedules", "Hospital info" to "contact")
    @Test fun finance() = checkRole("accountant", "Payments" to "payments", "Subscriptions" to "plans",
        "Refunds" to "refunds", "Reports" to "reports", "Ledger" to "staff/reports")
    @Test fun founder() = checkRole("founder", "Overview" to "admin/stats", "Patients" to "admin/users?role=patient",
        "Doctors" to "admin/doctors", "Hospitals" to "admin/hospitals", "Managers" to "hospital/managers",
        "Accountants" to "admin/users?role=accountant", "Support" to "refund-team/complaints",
        "Refunds" to "refund-team/refunds", "Audit history" to "admin/audit", "System settings" to "admin/settings")
}
