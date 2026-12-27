package com.sehatslot.app.ui.doctor

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.viewmodel.compose.viewModel
import com.sehatslot.app.data.doctor.DoctorRepository

private val TAB_TITLES = listOf("Today", "History", "Schedule", "Patients")

/** Milestone 5: doctor dashboard tab host, reachable from HOME for role == "doctor". The existing
 * DoctorProfileScreen (Milestones 1-2) is preserved and reachable via the profile icon, not deleted. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DoctorHomeScreen(
    repository: DoctorRepository,
    onOpenDayDetail: (Int) -> Unit,
    onOpenAppointmentsDetail: (Int) -> Unit,
    onOpenProfile: () -> Unit,
) {
    var chat by remember { androidx.compose.runtime.mutableStateOf(false) }
    if(chat) {
        androidx.activity.compose.BackHandler {chat=false}
        com.sehatslot.app.ui.operations.Operations("doctor/chats","Messages"){chat=false}
        return
    }
    var tab by remember { mutableIntStateOf(0) }
    val dayVm: DoctorDayViewModel = viewModel(factory = DoctorDayViewModelFactory(repository))
    val apptsVm: DoctorAppointmentsViewModel = viewModel(factory = DoctorAppointmentsViewModelFactory(repository))
    val scheduleVm: DoctorScheduleViewModel = viewModel(factory = DoctorScheduleViewModelFactory(repository))
    val patientVm: DoctorPatientViewModel = viewModel(factory = DoctorPatientViewModelFactory(repository))

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Doctor Dashboard") },
                actions = {
                    com.sehatslot.app.ui.update.UpdateAction()
                    androidx.compose.material3.TextButton({chat=true}){Text("Chat")}
                    IconButton(onClick = onOpenProfile) {
                        Icon(Icons.Filled.AccountCircle, contentDescription = "My Profile")
                    }
                },
            )
        },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            TabRow(selectedTabIndex = tab, modifier = Modifier) {
                TAB_TITLES.forEachIndexed { idx, title ->
                    Tab(selected = tab == idx, onClick = { tab = idx }, text = { Text(title) })
                }
            }
            when (tab) {
                0 -> DoctorDayScreen(dayVm, onOpenDetail = onOpenDayDetail)
                1 -> DoctorAppointmentsScreen(apptsVm, onOpenDetail = onOpenAppointmentsDetail)
                2 -> DoctorScheduleScreen(scheduleVm)
                3 -> DoctorPatientLookupScreen(patientVm)
            }
        }
    }
}
