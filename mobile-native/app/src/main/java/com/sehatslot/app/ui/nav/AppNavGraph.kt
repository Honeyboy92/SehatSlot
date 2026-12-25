package com.sehatslot.app.ui.nav

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.sehatslot.app.data.AuthRepository
import com.sehatslot.app.data.SessionState
import com.sehatslot.app.data.discovery.DiscoveryRepository
import com.sehatslot.app.data.profile.ProfileRepository
import com.sehatslot.app.data.update.UpdateRepository
import com.sehatslot.app.ui.auth.AuthViewModel
import com.sehatslot.app.ui.auth.AuthViewModelFactory
import com.sehatslot.app.ui.auth.LoginScreen
import com.sehatslot.app.ui.auth.RegisterScreen
import com.sehatslot.app.ui.discovery.DoctorDetailScreen
import com.sehatslot.app.ui.discovery.DoctorSearchScreen
import com.sehatslot.app.ui.home.RoleHomeScreen
import com.sehatslot.app.ui.profile.DoctorProfileScreen
import com.sehatslot.app.ui.profile.PatientProfileScreen
import com.sehatslot.app.ui.settings.SettingsScreen
import com.sehatslot.app.ui.update.UpdateDialogHost
import com.sehatslot.app.ui.update.UpdateViewModel
import com.sehatslot.app.ui.update.UpdateViewModelFactory

private object Routes {
    const val SPLASH = "splash"
    const val LOGIN = "login"
    const val REGISTER = "register"
    const val HOME = "home"
    const val SETTINGS = "settings"
    const val FIND_DOCTORS = "find_doctors"
    const val DOCTOR_DETAIL = "doctor_detail/{doctorId}"
    fun doctorDetail(id: Int) = "doctor_detail/$id"
}

/**
 * Backend (`requireRole` in middleware.ts) is always the final authority (condition #5) - this
 * graph only decides which screen to *show*; every data call a role-home screen makes is still
 * checked server-side regardless of what this nav state thinks the role is.
 */
@Composable
fun AppNavGraph(
    authRepository: AuthRepository,
    updateRepository: UpdateRepository,
    profileRepository: ProfileRepository,
    discoveryRepository: DiscoveryRepository,
) {
    val navController = rememberNavController()
    val vm: AuthViewModel = viewModel(factory = AuthViewModelFactory(authRepository))
    val updateVm: UpdateViewModel = viewModel(factory = UpdateViewModelFactory(updateRepository))
    val session by vm.session.collectAsState()

    LaunchedEffect(Unit) { vm.restoreSession() }
    // Requirement #1: automatic check at launch, independent of login state. This never installs
    // anything by itself - at most it shows UpdateDialogHost, which always waits for a tap.
    LaunchedEffect(Unit) { updateVm.checkForUpdate() }

    LaunchedEffect(session) {
        when (session) {
            is SessionState.LoggedIn -> navigateTo(navController, Routes.HOME)
            SessionState.LoggedOut -> navigateTo(navController, Routes.LOGIN)
            SessionState.Unknown -> Unit
        }
    }

    NavHost(navController = navController, startDestination = Routes.SPLASH) {
        composable(Routes.SPLASH) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        }
        composable(Routes.LOGIN) {
            LoginScreen(vm = vm, onRegister = { navController.navigate(Routes.REGISTER) })
        }
        composable(Routes.REGISTER) {
            RegisterScreen(vm = vm, onBackToLogin = { navController.popBackStack() })
        }
        composable(Routes.HOME) {
            val s = session
            if (s is SessionState.LoggedIn) {
                // Phase 3: patient and doctor get their real native profile screen as Home; every
                // other role keeps the Phase 2 placeholder until its own Phase builds the real
                // dashboard (Receptionist/Admin/Accountant/Founder - see RoleHomeScreen's KDoc).
                when (s.user.role) {
                    "patient" -> PatientProfileScreen(
                        repository = profileRepository,
                        onBack = {},
                        onLogout = { vm.logout() },
                        onSettings = { navController.navigate(Routes.SETTINGS) },
                        onFindDoctors = { navController.navigate(Routes.FIND_DOCTORS) },
                    )
                    "doctor" -> DoctorProfileScreen(
                        repository = profileRepository,
                        onBack = {},
                        onLogout = { vm.logout() },
                        onSettings = { navController.navigate(Routes.SETTINGS) },
                    )
                    else -> RoleHomeScreen(user = s.user, onLogout = { vm.logout() }, onSettings = { navController.navigate(Routes.SETTINGS) })
                }
            }
        }
        composable(Routes.SETTINGS) {
            SettingsScreen(updateVm = updateVm, onBack = { navController.popBackStack() })
        }
        composable(Routes.FIND_DOCTORS) {
            DoctorSearchScreen(
                repository = discoveryRepository,
                onBack = { navController.popBackStack() },
                onOpenDoctor = { id -> navController.navigate(Routes.doctorDetail(id)) },
            )
        }
        composable(Routes.DOCTOR_DETAIL) { backStackEntry ->
            val doctorId = backStackEntry.arguments?.getString("doctorId")?.toIntOrNull()
            if (doctorId != null) {
                DoctorDetailScreen(
                    repository = discoveryRepository,
                    doctorId = doctorId,
                    onBack = { navController.popBackStack() },
                    // Booking (Milestone 3: slot locking, payment, QR token) is its own pass -
                    // this is a real tap on a real open slot, not a stub button, but it does not
                    // yet create anything server-side; surfacing that honestly beats faking a booking.
                    onBookSlot = { _, _, _ -> },
                )
            }
        }
    }

    UpdateDialogHost(updateVm)
}

private fun navigateTo(nav: NavHostController, route: String) {
    if (nav.currentDestination?.route == route) return
    nav.navigate(route) {
        popUpTo(nav.graph.id) { inclusive = true }
        launchSingleTop = true
    }
}
