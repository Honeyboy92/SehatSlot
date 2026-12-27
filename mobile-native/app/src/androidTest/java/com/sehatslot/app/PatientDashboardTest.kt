package com.sehatslot.app

import android.os.SystemClock
import android.view.accessibility.AccessibilityNodeInfo
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import com.sehatslot.app.data.profile.*
import com.sehatslot.app.di.ServiceLocator
import com.sehatslot.app.ui.profile.PatientProfileScreen
import com.sehatslot.app.ui.theme.SehatSlotTheme
import com.sehatslot.app.ui.update.LocalUpdates
import com.sehatslot.app.ui.update.UpdateViewModel
import java.lang.reflect.Proxy
import java.util.concurrent.atomic.AtomicReference
import org.junit.Test
import retrofit2.Response

class PatientDashboardTest {
    private fun find(node: AccessibilityNodeInfo?, label: String): AccessibilityNodeInfo? {
        if (node == null) return null
        if (node.text?.toString() == label && node.isVisibleToUser) return node
        for (i in 0 until node.childCount) find(node.getChild(i), label)?.let { return it }
        return null
    }

    @Test fun patientActionsVisibleWithoutOverflow() {
        val api = Proxy.newProxyInstance(ProfileApi::class.java.classLoader, arrayOf(ProfileApi::class.java)) { _, method, _ ->
            check(method.name == "getPatientProfile")
            Response.success(PatientProfileResponse(PatientProfileDto(1, "Test Patient", "patient@example.org", patientCode = "P0001", age = 30)))
        } as ProfileApi
        val repo = ProfileRepository(api)
        val clicked = AtomicReference("")
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val updates = UpdateViewModel(ServiceLocator.updateRepository(activity.applicationContext))
                activity.setContent {
                    SehatSlotTheme {
                        CompositionLocalProvider(LocalUpdates provides updates) {
                            PatientProfileScreen(repo, onBack = {}, onLogout = { clicked.set("Log out") },
                                onSettings = { clicked.set("Settings") }, onFindDoctors = { clicked.set("Find Doctors") },
                                onMyAppointments = { clicked.set("Appointments") }, onMyPayments = { clicked.set("Payments") })
                        }
                    }
                }
            }
            val ui = InstrumentationRegistry.getInstrumentation().uiAutomation
            val deadline = SystemClock.elapsedRealtime() + 15000
            while (find(ui.rootInActiveWindow, "Edit profile") == null && SystemClock.elapsedRealtime() < deadline) {
                SystemClock.sleep(250)
            }
            val root = ui.rootInActiveWindow
            check(find(root, "⋮") == null)
            for (label in listOf("Find Doctors", "Appointments", "Messages", "Payments", "Membership", "Karachi map", "Support", "Settings", "Edit profile", "Log out")) {
                var node = checkNotNull(find(root, label)) { "Missing visible action: $label" }
                while (!node.isClickable) node = checkNotNull(node.parent) { "No clickable parent for $label" }
                if (label in listOf("Find Doctors", "Appointments", "Payments", "Settings", "Log out")) {
                    check(node.performAction(AccessibilityNodeInfo.ACTION_CLICK))
                    InstrumentationRegistry.getInstrumentation().waitForIdleSync()
                    check(clicked.get() == label) { "Incorrect callback: $label" }
                }
            }
        }
    }
}
