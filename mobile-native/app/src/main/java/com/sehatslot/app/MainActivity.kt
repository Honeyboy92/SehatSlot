package com.sehatslot.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import com.sehatslot.app.di.ServiceLocator
import com.sehatslot.app.ui.nav.AppNavGraph
import com.sehatslot.app.ui.theme.SehatSlotTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val authRepository = ServiceLocator.authRepository(applicationContext)
        val updateRepository = ServiceLocator.updateRepository(applicationContext)
        val profileRepository = ServiceLocator.profileRepository(applicationContext)
        val discoveryRepository = ServiceLocator.discoveryRepository(applicationContext)
        val bookingRepository = ServiceLocator.bookingRepository(applicationContext)
        val staffRepository = ServiceLocator.staffRepository(applicationContext)
        val doctorRepository = ServiceLocator.doctorRepository(applicationContext)
        val receptionRepository = ServiceLocator.receptionRepository(applicationContext)
        setContent {
            com.sehatslot.app.ui.theme.Appearance {
                com.sehatslot.app.ui.auth.Verification.Dialog()
                Surface(modifier = Modifier.fillMaxSize()) {
                    AppNavGraph(
                        authRepository = authRepository,
                        updateRepository = updateRepository,
                        profileRepository = profileRepository,
                        discoveryRepository = discoveryRepository,
                        bookingRepository = bookingRepository,
                        staffRepository = staffRepository,
                        doctorRepository = doctorRepository,
                        receptionRepository = receptionRepository,
                    )
                }
            }
        }
    }
}
