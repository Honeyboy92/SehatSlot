package com.sehatslot.app.data.reception

import com.sehatslot.app.ui.reception.ReceptionBoardViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.*
import org.junit.Test
import java.lang.reflect.Proxy
import retrofit2.Response

@OptIn(ExperimentalCoroutinesApi::class)
class ReceptionAssignmentTest {
    @Test fun unassignedTransferredAndAmbiguousAccountsCannotKeepPriorQueue() = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        try {
            var ids = listOf(1)
            var resultId = 1
            val calls = mutableListOf<Int>()
            val api = Proxy.newProxyInstance(ReceptionApi::class.java.classLoader, arrayOf(ReceptionApi::class.java)) { _,method,args ->
                when (method.name) {
                    "getHospitals" -> Response.success(ReceptionHospitalsResponse(ids.map { ReceptionHospitalDto(it,"Test") }))
                    "getBoard" -> {
                        calls.add(args[0] as Int)
                        Response.success(BoardResponse("2026-01-01", resultId))
                    }
                    else -> error("Unexpected API")
                }
            } as ReceptionApi
            val vm = ReceptionBoardViewModel(ReceptionRepository(api))
            fun refresh() {
                vm.loadHospitalsThenBoard()
                check(vm.state.value.board == null)
                advanceUntilIdle()
            }
            refresh()
            check(vm.state.value.board?.hospitalId == 1)
            ids = listOf(2)
            refresh()
            check(vm.state.value.board == null && vm.state.value.error != null)
            resultId = 2
            refresh()
            check(vm.state.value.board?.hospitalId == 2)
            ids = emptyList()
            refresh()
            check(vm.state.value.board == null)
            ids = listOf(1,2)
            refresh()
            check(vm.state.value.board == null)
            check(calls == listOf(1,2,2))
        } finally {
            Dispatchers.resetMain()
        }
    }
}
