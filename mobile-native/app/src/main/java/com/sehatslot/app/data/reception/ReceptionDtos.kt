package com.sehatslot.app.data.reception

import kotlinx.serialization.Serializable

/** Mirrors server/src/routes/reception.ts exactly (requireRole('receptionist')). No new
 * backend endpoints - the desk can check patients in, register walk-ins and skip/recall a
 * waiting patient; it cannot cancel, reorder, or take over a confirmed appointment. */

@Serializable
data class ReceptionHospitalDto(val id: Int, val name: String, val location: String? = null, val type: String? = null)

@Serializable
data class ReceptionHospitalsResponse(val hospitals: List<ReceptionHospitalDto> = emptyList())

@Serializable
data class QueueEntryDto(
    val id: Int, val patientName: String, val patientCode: String, val bookingCode: String? = null,
    val tokenNumber: String? = null, val tokenStatus: String? = null,
    val time: String, val endTime: String, val queueStatus: String,
    val source: String, val age: Int? = null, val gender: String? = null, val phone: String? = null,
    val deferredUntil: String? = null, val delayReason: String? = null, val arrivedAt: String? = null,
    val ahead: Int = 0, val waitMinutes: Int? = null,
)

@Serializable
data class QueueSummaryDto(
    val state: String = "not_started", val delayMinutes: Int = 0,
    val nowServing: NowServingDto? = null, val completed: Int = 0, val waiting: Int = 0,
    val skipped: Int = 0, val total: Int = 0, val clearsAt: String? = null,
)

@Serializable
data class NowServingDto(val tokenNumber: String? = null, val since: String? = null)

@Serializable
data class BoardDoctorDto(
    val id: Int, val name: String, val specialization: String? = null, val worksToday: Boolean = false,
    val state: String = "not_started", val summary: QueueSummaryDto? = null, val entries: List<QueueEntryDto> = emptyList(),
)

@Serializable
data class BoardStatsDto(
    val waiting: Int = 0, val arrived: Int = 0, val notArrived: Int = 0,
    val inConsultation: Int = 0, val completed: Int = 0, val skipped: Int = 0, val walkIns: Int = 0,
)

@Serializable
data class BoardResponse(
    val date: String, val hospitalId: Int, val doctors: List<BoardDoctorDto> = emptyList(),
    val stats: BoardStatsDto = BoardStatsDto(), val serverTime: String? = null,
)

@Serializable
data class LookupTokenDto(
    val tokenId: Int? = null, val tokenNumber: String? = null, val verificationCode: String? = null,
    val tokenStatus: String? = null, val appointmentId: Int, val bookingCode: String? = null,
    val date: String, val time: String, val endTime: String? = null, val appointmentStatus: String,
    val patientName: String, val patientCode: String, val doctorName: String, val specialization: String? = null,
    val hospitalName: String, val hospitalId: Int, val source: String? = null, val arrivedAt: String? = null,
    val queueStatus: String? = null, val isToday: Boolean = true, val state: String? = null,
)

@Serializable
data class LookupResponse(val token: LookupTokenDto)

@Serializable
data class CheckInRequest(val code: String? = null, val appointmentId: Int? = null, val method: String = "manual")

@Serializable
data class CheckInResponse(val ok: Boolean = true, val appointmentId: Int)

@Serializable
data class QueueActionRequest(val reason: String? = null)

@Serializable
data class FreeSlotDto(val time: String, val end: String)

@Serializable
data class WalkInDoctorDto(
    val id: Int, val name: String, val specialization: String? = null, val fee: Int? = null,
    val freeSlots: List<FreeSlotDto> = emptyList(), val nextFree: String? = null,
)

@Serializable
data class WalkInDoctorsResponse(val date: String, val hospitalId: Int, val doctors: List<WalkInDoctorDto> = emptyList())

@Serializable
data class CreateWalkInRequest(
    val hospitalId: Int, val doctorId: Int, val time: String? = null,
    val fullName: String, val phone: String, val age: Int? = null, val gender: String? = null,
    val cashCollected: Int? = null,
)

@Serializable
data class WalkInTicketDto(
    val appointmentId: Int? = null, val tokenNumber: String? = null, val bookingCode: String? = null,
    val patientName: String? = null, val doctorName: String? = null, val time: String? = null, val qr: String? = null,
)

@Serializable
data class CreateWalkInResponse(val ok: Boolean = true, val ticket: WalkInTicketDto)

@Serializable
data class ReceptionProfileDto(val id: Int, val fullName: String, val email: String? = null, val profilePicture: String? = null)

@Serializable
data class ReceptionProfileResponse(val profile: ReceptionProfileDto)

@Serializable
data class OkResponse(val ok: Boolean = true)
