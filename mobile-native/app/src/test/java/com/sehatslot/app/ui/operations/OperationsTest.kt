package com.sehatslot.app.ui.operations

import org.junit.Assert.*
import org.junit.Test
import kotlinx.serialization.json.*

class OperationsTest {
    @Test fun featuredRoutesAreRoleSpecific() {
        for (role in listOf("doctor","founder","admin","patient","receptionist","hospital_admin","accountant","refund_team")) {
            val routes = com.sehatslot.app.ui.dashboard.toolsFor(role).map { it.route }
            assertEquals(role == "doctor", "doctor/profile" in routes)
            assertEquals(role == "founder", "admin/featured" in routes)
        }
    }
    @Test fun registrationMatchesServerFormat() {
        assertEquals("123-P",registration(" 123-p "))
        listOf("", "AB", "ABC", "3-2-", "123 45", "1".repeat(33)).forEach { assertNull(registration(it)) }
    }
    @Test fun reviewNeedsConfirmationOrReason() {
        assertNull(decision(false,""))
        assertNull(decision(false," ab "))
        assertNull(decision(true,"Mismatch"))
        assertNull(decision(false,"a".repeat(301)))
        assertEquals(payload("approve" to true,"checked" to true),decision(true,""))
        assertEquals(payload("approve" to false,"reason" to "Mismatch"),decision(false," Mismatch "))
    }
    @Test fun csvExcludesIdentifiersAndFormulaCells() {
        val row=payload("type" to "=SUM(1)", "id" to 7, "at" to "2026-12-26", "amount" to -500,
            "patientName" to "Private", "reference" to "Hidden", "status" to "processed")
        assertEquals("type,id,at,amount,status\r\nSUM1,7,2026-12-26,-500,processed",exportRows(listOf(row)))
    }
    @Test fun permissionsAreBooleans() {
        val row=payload("manageStaff" to false,"manageSchedule" to true,"id" to 2)
        assertFalse(row.getValue("manageStaff").jsonPrimitive.isString)
        assertTrue(row.getValue("manageSchedule").jsonPrimitive.boolean)
        assertEquals(2,row.getValue("id").jsonPrimitive.int)
    }
    @Test fun missingAssignmentsAreEmpty() {
        assertTrue(buildJsonObject { put("staff",JsonNull) }.rows("staff").isEmpty())
    }
    @Test fun networkErrorHidesRequestDetails() {
        assertFalse(messageFor(java.io.IOException("Private")).contains("Private"))
    }
}
