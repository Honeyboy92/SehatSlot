package com.sehatslot.app.ui.reception

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.viewmodel.compose.viewModel
import com.sehatslot.app.data.reception.ReceptionRepository

private val TAB_TITLES = listOf("Board", "Check-in", "Walk-in")

/** Milestone 6: Receptionist dashboard tab host, now shown at HOME for role == "receptionist",
 * replacing the Phase 2 RoleHomeScreen placeholder there. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReceptionHomeScreen(
    repository: ReceptionRepository,
    route: String,
    onHome: () -> Unit,
) {
    val tab = when (route) { "board" -> 0; "walk" -> 2; else -> 1 }
    val boardVm: ReceptionBoardViewModel = viewModel(factory = ReceptionBoardViewModelFactory(repository))
    val checkInVm: ReceptionCheckInViewModel = viewModel(factory = ReceptionCheckInViewModelFactory(repository))
    val walkInVm: ReceptionWalkInViewModel = viewModel(factory = ReceptionWalkInViewModelFactory(repository))

    Scaffold(
        topBar = { com.sehatslot.app.ui.dashboard.SectionBar(TAB_TITLES[tab], onHome) },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            when (tab) {
                0 -> ReceptionBoardScreen(boardVm)
                1 -> ReceptionCheckInScreen(checkInVm, route == "scan")
                2 -> ReceptionWalkInScreen(walkInVm)
            }
        }
    }
}
