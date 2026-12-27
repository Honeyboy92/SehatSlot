package com.sehatslot.app.ui.nav

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.saveable.rememberSaveable
import com.sehatslot.app.ui.dashboard.*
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
import com.sehatslot.app.data.booking.BookingRepository
import com.sehatslot.app.data.discovery.DiscoveryRepository
import com.sehatslot.app.data.profile.ProfileRepository
import com.sehatslot.app.data.doctor.DoctorRepository
import com.sehatslot.app.data.reception.ReceptionRepository
import com.sehatslot.app.data.staff.StaffRepository
import com.sehatslot.app.data.update.UpdateRepository
import com.sehatslot.app.ui.auth.AuthViewModel
import com.sehatslot.app.ui.auth.AuthViewModelFactory
import com.sehatslot.app.ui.auth.LoginScreen
import com.sehatslot.app.ui.auth.RegisterScreen
import com.sehatslot.app.ui.booking.AppointmentDetailScreen
import com.sehatslot.app.ui.booking.AppointmentListScreen
import com.sehatslot.app.ui.booking.BookingConfirmScreen
import com.sehatslot.app.ui.booking.PatientPaymentsScreen
import com.sehatslot.app.ui.booking.PaymentScreen
import com.sehatslot.app.ui.discovery.DoctorDetailScreen
import com.sehatslot.app.ui.discovery.DoctorSearchScreen
import com.sehatslot.app.ui.doctor.DoctorAppointmentDetailScreen
import com.sehatslot.app.ui.doctor.DoctorAppointmentDetailViewModelFactory
import com.sehatslot.app.ui.doctor.DoctorHomeScreen
import com.sehatslot.app.ui.home.RoleHomeScreen
import com.sehatslot.app.ui.profile.DoctorProfileScreen
import com.sehatslot.app.ui.profile.PatientProfileScreen
import com.sehatslot.app.ui.reception.ReceptionHomeScreen
import com.sehatslot.app.ui.settings.SettingsScreen
import com.sehatslot.app.ui.staff.AccountantHomeScreen
import com.sehatslot.app.ui.update.UpdateDialogHost
import com.sehatslot.app.ui.update.UpdateViewModel
import com.sehatslot.app.ui.update.UpdateViewModelFactory
import java.net.URLDecoder
import java.net.URLEncoder

private object Routes {
    const val SPLASH = "splash"
    const val LOGIN = "login"
    const val REGISTER = "register"
    const val HOME = "home"
    const val SETTINGS = "settings"
    const val FIND_DOCTORS = "find_doctors"
    const val DOCTOR_DETAIL = "doctor_detail/{doctorId}"
    fun doctorDetail(id: Int) = "doctor_detail/$id"

    const val BOOKING_CONFIRM = "booking_confirm/{doctorId}/{hospitalId}/{date}/{time}"
    fun bookingConfirm(doctorId: Int, hospitalId: Int, date: String, time: String) =
        "booking_confirm/$doctorId/$hospitalId/${enc(date)}/${enc(time)}"

    const val BOOKING_PAYMENT = "booking_payment/{appointmentId}/{amountDue}/{holdMinutes}"
    fun bookingPayment(appointmentId: Int, amountDue: Int, holdMinutes: Int) = "booking_payment/$appointmentId/$amountDue/$holdMinutes"

    const val APPOINTMENTS = "appointments"
    const val APPOINTMENT_DETAIL = "appointment_detail/{appointmentId}"
    fun appointmentDetail(id: Int) = "appointment_detail/$id"
    const val MY_PAYMENTS = "my_payments"

    const val DOCTOR_PROFILE = "doctor_profile"
    const val DOCTOR_APPOINTMENT_DETAIL = "doctor_appointment_detail/{appointmentId}"
    fun doctorAppointmentDetail(id: Int) = "doctor_appointment_detail/$id"

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")
    fun dec(s: String) = URLDecoder.decode(s, "UTF-8")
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
    bookingRepository: BookingRepository,
    staffRepository: StaffRepository,
    doctorRepository: DoctorRepository,
    receptionRepository: ReceptionRepository,
) {
    val navController = rememberNavController()
    val vm: AuthViewModel = viewModel(factory = AuthViewModelFactory(authRepository))
    val updateVm: UpdateViewModel = viewModel(factory = UpdateViewModelFactory(updateRepository))
    val session by vm.session.collectAsState()

    (session as? SessionState.LoggedIn)?.user?.let {
        com.sehatslot.app.ChatAlerts(it.id,it.role)
    }
    LaunchedEffect(Unit) { vm.restoreSession() }
    // Requirement #1: automatic check at launch, independent of login state. This never installs
    // anything by itself - at most it shows UpdateDialogHost, which always waits for a tap.
    if (com.sehatslot.app.BuildConfig.DEBUG) LaunchedEffect(Unit) { updateVm.checkForUpdate() }

    LaunchedEffect(session) {
        when (session) {
            is SessionState.LoggedIn -> navigateTo(navController, Routes.HOME)
            SessionState.LoggedOut -> navigateTo(navController, Routes.LOGIN)
            SessionState.Unknown -> Unit
        }
    }

    androidx.compose.runtime.CompositionLocalProvider(com.sehatslot.app.ui.update.LocalUpdates provides updateVm) {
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
                val role = s.user.role
                val tools = toolsFor(role)
                var route by rememberSaveable(s.user.id, role) { mutableStateOf("") }
                val selected = tools.find { it.route == route }
                val home = { route = "" }
                if (route == "karachi-map") {
                    com.sehatslot.app.ui.discovery.KarachiMapScreen(home)
                    return@composable
                }
                if (tools.isNotEmpty() && selected == null) {
                    StaffDashboard(role, s.user.fullName, { navController.navigate(Routes.SETTINGS) }, { vm.logout() }) {
                        if (it == "profile") navController.navigate(Routes.DOCTOR_PROFILE) else route = it
                    }
                    return@composable
                }
                androidx.activity.compose.BackHandler(enabled = selected != null, onBack = home)
                if (selected != null && (route.contains("/") || role == "hospital_admin")) {
                    val path = if (role == "hospital_admin") "hospital/desk" else route
                    com.sehatslot.app.ui.operations.Operations(path, selected.label, deskSection = route, back = home)
                    return@composable
                }
                when (role) {
                    "patient" -> PatientProfileScreen(
                        repository = profileRepository,
                        onBack = {},
                        onLogout = { vm.logout() },
                        onSettings = { navController.navigate(Routes.SETTINGS) },
                        onFindDoctors = { navController.navigate(Routes.FIND_DOCTORS) },
                        onMyAppointments = { navController.navigate(Routes.APPOINTMENTS) },
                        onMyPayments = { navController.navigate(Routes.MY_PAYMENTS) },
                    )
                    "doctor" -> DoctorHomeScreen(
                        repository = doctorRepository, tab = tools.indexOf(requireNotNull(selected)), onHome = home,
                        onOpenDayDetail = { id -> navController.navigate(Routes.doctorAppointmentDetail(id)) },
                        onOpenAppointmentsDetail = { id -> navController.navigate(Routes.doctorAppointmentDetail(id)) },
                    )
                    "accountant" -> AccountantHomeScreen(staffRepository, tools.indexOf(requireNotNull(selected)), home)
                    "receptionist" -> ReceptionHomeScreen(receptionRepository, route, home)
                    "refund_team" -> com.sehatslot.app.ui.operations.Operations("refund-team/refunds", "Refund team") { vm.logout() }
                    else -> RoleHomeScreen(user = s.user, onLogout = { vm.logout() }, onSettings = { navController.navigate(Routes.SETTINGS) })
                }
            }
        }
        composable(Routes.SETTINGS) {
            SettingsScreen(onBack = { navController.popBackStack() })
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
                    onBookSlot = { hospitalId, date, time ->
                        navController.navigate(Routes.bookingConfirm(doctorId, hospitalId, date, time))
                    },
                )
            }
        }
        composable(Routes.BOOKING_CONFIRM) { backStackEntry ->
            val args = backStackEntry.arguments
            val doctorId = args?.getString("doctorId")?.toIntOrNull()
            val hospitalId = args?.getString("hospitalId")?.toIntOrNull()
            val date = args?.getString("date")?.let { Routes.dec(it) }
            val time = args?.getString("time")?.let { Routes.dec(it) }
            if (doctorId != null && hospitalId != null && date != null && time != null) {
                BookingConfirmScreen(
                    discoveryRepository = discoveryRepository,
                    bookingRepository = bookingRepository,
                    doctorId = doctorId,
                    hospitalId = hospitalId,
                    date = date,
                    time = time,
                    onBack = { navController.popBackStack() },
                    onReserved = { appointmentId, amountDue, requiresPayment, holdMinutes ->
                        if (requiresPayment) {
                            navController.navigate(Routes.bookingPayment(appointmentId, amountDue, holdMinutes)) {
                                popUpTo(Routes.FIND_DOCTORS)
                            }
                        } else {
                            // Fully discounted (amountDue == 0): patient.ts issues the token immediately,
                            // nothing to pay - go straight to the confirmed appointment and its QR token.
                            navController.navigate(Routes.appointmentDetail(appointmentId)) { popUpTo(Routes.FIND_DOCTORS) }
                        }
                    },
                )
            }
        }
        composable(Routes.BOOKING_PAYMENT) { backStackEntry ->
            val args = backStackEntry.arguments
            val appointmentId = args?.getString("appointmentId")?.toIntOrNull()
            val amountDue = args?.getString("amountDue")?.toIntOrNull()
            val holdMinutes = args?.getString("holdMinutes")?.toIntOrNull()
            if (appointmentId != null && amountDue != null && holdMinutes != null) {
                PaymentScreen(
                    repository = bookingRepository,
                    appointmentId = appointmentId,
                    amountDue = amountDue,
                    holdMinutes = holdMinutes,
                    onBack = { navController.popBackStack() },
                    onSubmitted = {
                        navController.navigate(Routes.appointmentDetail(appointmentId)) { popUpTo(Routes.HOME) }
                    },
                    onExpiredRestart = { navController.navigate(Routes.FIND_DOCTORS) { popUpTo(Routes.HOME) } },
                )
            }
        }
        composable(Routes.APPOINTMENTS) {
            AppointmentListScreen(
                repository = bookingRepository,
                onBack = { navController.popBackStack() },
                onOpenAppointment = { id -> navController.navigate(Routes.appointmentDetail(id)) },
            )
        }
        composable(Routes.APPOINTMENT_DETAIL) { backStackEntry ->
            val id = backStackEntry.arguments?.getString("appointmentId")?.toIntOrNull()
            if (id != null) {
                AppointmentDetailScreen(repository = bookingRepository, appointmentId = id, onBack = { navController.popBackStack() })
            }
        }
        composable(Routes.MY_PAYMENTS) {
            PatientPaymentsScreen(repository = bookingRepository, onBack = { navController.popBackStack() })
        }
        composable(Routes.DOCTOR_PROFILE) {
            DoctorProfileScreen(
                repository = profileRepository,
                onBack = { navController.popBackStack() },
                onLogout = { vm.logout() },
                onSettings = { navController.navigate(Routes.SETTINGS) },
            )
        }
        composable(Routes.DOCTOR_APPOINTMENT_DETAIL) { backStackEntry ->
            val id = backStackEntry.arguments?.getString("appointmentId")?.toIntOrNull()
            if (id != null) {
                val detailVm = viewModel<com.sehatslot.app.ui.doctor.DoctorAppointmentDetailViewModel>(
                    factory = DoctorAppointmentDetailViewModelFactory(doctorRepository, id),
                    key = "doctor_appt_detail_$id",
                )
                DoctorAppointmentDetailScreen(viewModel = detailVm, onBack = { navController.popBackStack() })
            }
        }
    }

    }
    if (com.sehatslot.app.BuildConfig.DEBUG) UpdateDialogHost(updateVm)
}

private fun navigateTo(nav: NavHostController, route: String) {
    if (nav.currentDestination?.route == route) return
    nav.navigate(route) {
        popUpTo(nav.graph.id) { inclusive = true }
        launchSingleTop = true
    }
}
