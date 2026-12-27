package com.sehatslot.app

import androidx.test.platform.app.InstrumentationRegistry
import com.sehatslot.app.data.*
import com.sehatslot.app.data.dto.RegisterResponse
import com.sehatslot.app.data.dto.UserDto
import com.sehatslot.app.ui.auth.AuthViewModel
import org.junit.Test
import retrofit2.Response
import java.lang.reflect.Proxy

class RegistrationTest {
    @Test fun doctorYearsAndVerification() {
        val calls = mutableListOf<String>()
        val api = Proxy.newProxyInstance(AuthApi::class.java.classLoader,arrayOf(AuthApi::class.java)) { _, method, _ ->
            calls.add(method.name)
            when (method.name) {
                "registerDoctor" -> Response.success(RegisterResponse(verificationRequired=true,email="doctor@example.org"))
                "verify" -> Response.success(RegisterResponse(doctorCode="D001",message="Pending review"))
                else -> error("Unexpected call")
            }
        } as AuthApi
        val repo = AuthRepository(api, object:SessionCookieStore { override fun clear() = Unit })
        val vm = AuthViewModel(repo)
        val inst = InstrumentationRegistry.getInstrumentation()
        fun submit(years:String) = inst.runOnMainSync {
            vm.registerDoctor("Sample Doctor","doctor@example.org","Test-only123","Cardiology","MBBS","Clinic",years)
        }
        for (years in listOf("", "-1", "71", "x")) { submit(years); check(vm.ui.value.error != null) }
        check(calls.isEmpty())
        for (years in listOf("0","5","70")) {
            submit(years)
            inst.waitForIdleSync()
            check(vm.ui.value.pendingVerificationEmail == "doctor@example.org")
            inst.runOnMainSync { vm.verifyCode("doctor@example.org","123456") }
            inst.waitForIdleSync()
            check(vm.ui.value.doctorRegistrationNotice?.contains("D001") == true)
            check(vm.ui.value.pendingVerificationEmail == null)
            check(repo.session.value !is SessionState.LoggedIn)
        }
        check(calls == List(3) { listOf("registerDoctor","verify") }.flatten())
    }

    @Test fun patientVerificationStillLogsIn() {
        val patient=UserDto(10,"patient","Test Patient","patient@example.org")
        val api=Proxy.newProxyInstance(AuthApi::class.java.classLoader,arrayOf(AuthApi::class.java)) { _,_,_ ->
            Response.success(RegisterResponse(user=patient))
        } as AuthApi
        val repo=AuthRepository(api, object:SessionCookieStore { override fun clear() = Unit })
        val vm=AuthViewModel(repo)
        val inst=InstrumentationRegistry.getInstrumentation()
        inst.runOnMainSync { vm.verifyCode(patient.email,"123456") }
        inst.waitForIdleSync()
        check(repo.session.value == SessionState.LoggedIn(patient))
    }
}
