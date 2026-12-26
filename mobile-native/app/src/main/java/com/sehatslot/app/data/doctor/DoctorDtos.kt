package com.sehatslot.app.data.doctor

import kotlinx.serialization.Serializable

/** Mirrors server/src/routes/doctor.ts exactly. No new backend endpoints. */

@Serializable
data class DoctorHospitalDto(val id: Int, val name: String, val type: String? = null, val location: String? = null, val approved: Boolean? = null, val fee: Int? = null, val effectiveFee: Int? = null)

@Serializable
data class DoctorHospitalsResponse(val mine: List<DoctorHospitalDto> = emptyList(), val all: List<DoctorHospitalDto> = emptyList())

@Serializable
data class LinkHospitalRequest(val hospitalId: Int)

@Serializable
data class BreakDto(val startTime: String, val endTime: String, val label: String = "")

@Serializable
data class ScheduleDto(
    val id: Int, val hospitalId: Int, val hospitalName: String, val dayOfWeek: Int,
    val startTime: String, val endTime: String, val slotMinutes: Int, val maxTokens: Int,
    val breaks: List<BreakDto> = emptyList(),
)

@Serializable
data class SchedulesResponse(val schedules: List<ScheduleDto>)

@Serializable
data class CreateScheduleRequest(
    val hospitalId: Int, val dayOfWeek: Int, val startTime: String, val endTime: String,
    val slotMinutes: Int, val maxTokens: Int, val breaks: List<BreakDto> = emptyList(),
)

@Serializable
data class UpdateScheduleRequest(val startTime: String, val endTime: String, val slotMinutes: Int, val maxTokens: Int, val breaks: List<BreakDto> = emptyList())

@Serializable
data class ExceptionDto(val id: Int, val date: String, val startTime: String? = null, val endTime: String? = null, val reason: String? = null, val hospitalId: Int? = null, val hospitalName: String? = null)

@Serializable
data class ExceptionsResponse(val exceptions: List<ExceptionDto>)

@Serializable
data class CreateExceptionRequest(val date: String, val hospitalId: Int? = null, val startTime: String? = null, val endTime: String? = null, val reason: String = "")

@Serializable
data class DoctorAppointmentDto(
    val id: Int, val bookingCode: String? = null, val date: String, val time: String, val endTime: String,
    val status: String, val doctorAccepted: Boolean? = null,
    val patientName: String, val patientCode: String, val age: Int? = null,
    val hospitalName: String, val tokenNumber: String? = null, val tokenStatus: String? = null,
)

@Serializable
data class DoctorAppointmentsResponse(val appointments: List<DoctorAppointmentDto>)

@Serializable
data class DayAppointmentDto(
    val id: Int, val bookingCode: String? = null, val date: String, val time: String, val endTime: String, val durationMinutes: Int,
    val status: String, val queueStatus: String? = null, val source: String? = null,
    val arrivedAt: String? = null, val delayedUntil: String? = null, val delayReason: String? = null,
    val cancelReason: String? = null, val hospitalId: Int, val hospitalName: String,
    val patientName: String, val patientCode: String, val age: Int? = null, val gender: String? = null, val phone: String? = null,
    val tokenNumber: String? = null, val tokenStatus: String? = null,
)

@Serializable
data class DayStatsDto(val total: Int = 0, val completed: Int = 0, val cancelled: Int = 0, val inConsultation: Int = 0, val waiting: Int = 0, val arrived: Int = 0, val delayed: Int = 0, val walkIns: Int = 0)

@Serializable
data class DayResponse(val date: String, val today: String, val appointments: List<DayAppointmentDto> = emptyList(), val stats: DayStatsDto = DayStatsDto())

@Serializable
data class AppointmentEventDto(val event: String, val detail: String? = null, val at: String)

@Serializable
data class PreviousVisitDto(val id: Int, val date: String, val time: String, val status: String)

@Serializable
data class PrescriptionSummaryDto(val id: Int, val at: String, val diagnosis: String? = null)

@Serializable
data class AppointmentDetailDto(
    val id: Int, val patientId: Int, val bookingCode: String? = null, val date: String, val time: String, val status: String,
    val fee: Int? = null, val arrivedAt: String? = null, val delayReason: String? = null, val cancelReason: String? = null,
    val patientName: String, val patientCode: String, val age: Int? = null, val gender: String? = null, val phone: String? = null,
    val hospitalName: String, val tokenNumber: String? = null,
)

@Serializable
data class DoctorAppointmentDetailResponse(
    val appointment: AppointmentDetailDto, val events: List<AppointmentEventDto> = emptyList(),
    val previous: List<PreviousVisitDto> = emptyList(), val prescriptions: List<PrescriptionSummaryDto> = emptyList(),
)

@Serializable
data class DelayRequest(val minutes: Int, val reason: String = "")

@Serializable
data class ReasonRequest(val reason: String)

@Serializable
data class CancelResultResponse(val ok: Boolean = true, val refundAmount: Int = 0)

@Serializable
data class AbsentRequest(val date: String, val hospitalId: Int? = null, val reason: String)

@Serializable
data class AbsentResponse(val ok: Boolean = true, val cancelled: Int = 0, val skipped: Int = 0, val refundRequested: Int = 0)

@Serializable
data class PatientLookupDto(val id: Int, val fullName: String, val profilePicture: String? = null, val patientCode: String, val age: Int? = null)

@Serializable
data class VisitDto(val id: Int, val date: String, val status: String)

@Serializable
data class RxItemDto(val medicine: String, val dosage: String, val instructions: String? = null, val duration: String)

@Serializable
data class PastPrescriptionDto(val id: Int, val createdAt: String, val notes: String? = null, val items: List<RxItemDto> = emptyList())

@Serializable
data class PatientLookupResponse(val patient: PatientLookupDto, val visits: List<VisitDto> = emptyList(), val prescriptions: List<PastPrescriptionDto> = emptyList())

@Serializable
data class CreatePrescriptionRequest(val patientCode: String, val appointmentId: Int? = null, val notes: String = "", val items: List<RxItemDto>)

@Serializable
data class CreatePrescriptionResponse(val prescriptionId: Int)

@Serializable
data class PrescriptionListItemDto(val id: Int, val createdAt: String, val patientName: String, val patientCode: String, val itemCount: Int)

@Serializable
data class PrescriptionsResponse(val prescriptions: List<PrescriptionListItemDto>)

@Serializable
data class OkResponse(val ok: Boolean = true)
