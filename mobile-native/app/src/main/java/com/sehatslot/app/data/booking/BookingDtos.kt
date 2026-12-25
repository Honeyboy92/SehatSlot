package com.sehatslot.app.data.booking

import kotlinx.serialization.Serializable

@Serializable
data class CreateAppointmentRequest(val doctorId: Int, val hospitalId: Int, val date: String, val time: String)

@Serializable
data class CreateAppointmentResponse(val appointmentId: Int, val amountDue: Int, val requiresPayment: Boolean, val holdMinutes: Int)

/** Mirrors patient.ts's APPT_SELECT exactly - one shape for both the list and (nested) the detail call. */
@Serializable
data class AppointmentDto(
    val id: Int,
    val bookingCode: String? = null,
    val date: String,
    val time: String,
    val endTime: String,
    val durationMinutes: Int,
    val status: String,
    val queueStatus: String? = null,
    val fee: Int,
    val discount: Int,
    val amountDue: Int,
    val holdUntil: String? = null,
    val doctorAccepted: Boolean? = null,
    val rescheduleCount: Int = 0,
    val cancelledAt: String? = null,
    val cancelReason: String? = null,
    val confirmedAt: String? = null,
    val doctorId: Int,
    val hospitalId: Int,
    val hoursToStart: Double? = null,
    val doctorName: String,
    val specialization: String,
    val hospitalName: String,
    val hospitalLocation: String? = null,
    val hospitalCode: String? = null,
    val tokenNumber: String? = null,
    val tokenStatus: String? = null,
    val expiresAt: String? = null,
    val paymentStatus: String? = null,
    val refundStatus: String? = null,
    val refundAmount: Int? = null,
    val canCancel: Boolean = false,
    val canReschedule: Boolean = false,
)

@Serializable
data class AppointmentsResponse(val appointments: List<AppointmentDto>)

@Serializable
data class AppointmentFlagsDto(
    val canCancel: Boolean = false,
    val cancelNote: String = "",
    val canReschedule: Boolean = false,
    val rescheduleNote: String = "",
    val refundIfCancelled: Int = 0,
)

@Serializable
data class AppointmentEventDto(val event: String, val detail: String? = null, val at: String)

@Serializable
data class AppointmentDetailResponse(
    val appointment: AppointmentDto,
    val flags: AppointmentFlagsDto,
    val events: List<AppointmentEventDto> = emptyList(),
)

@Serializable
data class PaymentMethodDto(
    val id: Int, val name: String, val kind: String,
    val accountTitle: String? = null, val accountNumber: String? = null, val bankName: String? = null, val instructions: String? = null,
)

@Serializable
data class PaymentMethodsResponse(val methods: List<PaymentMethodDto>)

@Serializable
data class OkMessageResponse(val ok: Boolean = true, val message: String? = null)

@Serializable
data class CancelResponse(val ok: Boolean = true, val refundAmount: Int = 0)

@Serializable
data class TokenDto(
    val tokenId: Int, val tokenNumber: String, val verificationCode: String, val tokenStatus: String,
    val expiresAt: String? = null, val verifiedAt: String? = null,
    val appointmentId: Int, val bookingCode: String? = null, val date: String, val time: String, val endTime: String,
    val durationMinutes: Int, val appointmentStatus: String,
    val patientName: String, val patientCode: String,
    val doctorName: String, val specialization: String, val hospitalName: String, val hospitalLocation: String? = null,
    val qr: String,
)

@Serializable
data class TokenResponse(val token: TokenDto)

@Serializable
data class ReceiptPartyDto(val name: String, val code: String? = null, val specialization: String? = null, val address: String? = null, val phone: String? = null)

@Serializable
data class ReceiptAppointmentDto(val date: String, val time: String, val endTime: String, val durationMinutes: Int, val rescheduled: Int = 0)

@Serializable
data class ReceiptPaymentDto(val fee: Int, val discount: Int, val total: Int, val paid: Int, val method: String? = null, val reference: String? = null)

@Serializable
data class ReceiptDto(
    val receiptNo: String, val bookingCode: String, val bookingStatus: String,
    val tokenNumber: String? = null, val tokenStatus: String? = null, val verificationCode: String? = null, val qr: String? = null,
    val patient: ReceiptPartyDto, val doctor: ReceiptPartyDto, val hospital: ReceiptPartyDto,
    val appointment: ReceiptAppointmentDto, val payment: ReceiptPaymentDto,
)

@Serializable
data class ReceiptResponse(val receipt: ReceiptDto)

@Serializable
data class PatientPaymentDto(
    val id: Int, val amount: Int, val reference: String, val status: String, val receiptNo: String? = null,
    val reviewNote: String? = null, val createdAt: String, val reviewedAt: String? = null,
    val method: String? = null, val appointmentId: Int, val date: String, val doctorName: String,
)

@Serializable
data class PatientSubscriptionPaymentDto(
    val id: Int, val plan: String, val amount: Int, val status: String, val reference: String,
    val createdAt: String, val startsAt: String? = null, val endsAt: String? = null,
)

@Serializable
data class PatientPaymentsResponse(val payments: List<PatientPaymentDto>, val subscriptionPayments: List<PatientSubscriptionPaymentDto> = emptyList())
