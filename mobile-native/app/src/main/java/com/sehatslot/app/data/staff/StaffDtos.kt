package com.sehatslot.app.data.staff

import kotlinx.serialization.Serializable

/** Mirrors server/src/routes/staff.ts exactly (accountant+founder role, "staffRouter"). No new
 * backend endpoints - this file only adds Kotlin shapes for what already exists there. */

@Serializable
data class PaymentReviewDto(
    val id: Int, val amount: Int, val reference: String, val status: String,
    val payerAccount: String? = null, val paidAt: String? = null, val receiptNo: String? = null,
    val receivedAmount: Int? = null, val verifiedInProvider: Boolean? = null,
    val appointmentStatus: String, val methodAccount: String? = null, val bankName: String? = null,
    val createdAt: String, val reviewNote: String? = null, val reviewedAt: String? = null,
    val method: String? = null, val patientName: String, val patientCode: String,
    val appointmentId: Int, val bookingCode: String? = null, val date: String, val time: String, val amountDue: Int,
    val doctorName: String, val hospitalName: String,
)

@Serializable
data class PaymentsReviewResponse(val payments: List<PaymentReviewDto>)

@Serializable
data class PaymentDecisionRequest(val decision: String, val note: String = "", val receivedAmount: Int? = null, val verifiedInProvider: Boolean? = null)

@Serializable
data class SubscriptionReviewDto(
    val id: Int, val amount: Int, val reference: String, val status: String, val createdAt: String,
    val plan: String, val durationDays: Int, val patientName: String, val patientCode: String, val method: String? = null,
)

@Serializable
data class SubscriptionsReviewResponse(val subscriptions: List<SubscriptionReviewDto>)

@Serializable
data class SubscriptionDecisionRequest(val decision: String, val verifiedAmount:Int?=null)

@Serializable
data class RefundViewDto(
    val id: Int, val reason: String, val refundPercent: Int, val originalAmount: Int, val refundAmount: Int, val status: String,
    val dueBy: String? = null, val createdAt: String, val overdue: Boolean = false, val refundReference: String? = null,
    val note: String? = null, val processedAt: String? = null, val patientName: String, val patientCode: String,
    val tokenNumber: String? = null, val date: String,
)

@Serializable
data class RefundsViewResponse(val refunds: List<RefundViewDto>)

@Serializable
data class FinancialSummaryDto(
    val appointmentRevenue: Int = 0, val subscriptionRevenue: Int = 0,
    val refundsPaid: Int = 0, val refundsPending: Int = 0, val paymentsPending: Int = 0,
)

@Serializable
data class TransactionDto(val type: String, val id: Int, val at: String? = null, val amount: Int, val status: String, val patientName: String, val reference: String? = null)

@Serializable
data class ReportsResponse(val summary: FinancialSummaryDto, val transactions: List<TransactionDto> = emptyList())

@Serializable
data class OkResponse(val ok: Boolean = true)
