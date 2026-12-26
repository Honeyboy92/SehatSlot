package com.sehatslot.app.ui.operations

import org.junit.Assert.*
import org.junit.Test
import kotlinx.serialization.json.*

class OperationsTest {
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
