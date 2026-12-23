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
import com.sehatslot.app.ui.auth.AuthViewModel
import com.sehatslot.app.ui.auth.AuthViewModelFactory
import com.sehatslot.app.ui.auth.LoginScreen
import com.sehatslot.app.ui.auth.RegisterScreen
import com.sehatslot.app.ui.home.RoleHomeScreen

private object Routes {
    const val SPLASH = "splash"
    const val LOGIN = "login"
    const val REGISTER = "register"
    const val HOME = "home"
}

/**
 * Backend (`requireRole` in middleware.ts) is always the final authority (condition #5) - this
 * graph only decides which screen to *show*; every data call a role-home screen makes is still
 * checked server-side regardless of what this nav state thinks the role is.
 */
@Composable
fun AppNavGraph(authRepository: AuthRepository) {
    val navController = rememberNavController()
    val vm: AuthViewModel = viewModel(factory = AuthViewModelFactory(authRepository))
    val session by vm.session.collectAsState()

    LaunchedEffect(Unit) { vm.restoreSession() }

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
                RoleHomeScreen(user = s.user, onLogout = { vm.logout() })
            }
        }
    }
}

private fun navigateTo(nav: NavHostController, route: String) {
    if (nav.currentDestination?.route == route) return
    nav.navigate(route) {
        popUpTo(nav.graph.id) { inclusive = true }
        launchSingleTop = true
    }
}
