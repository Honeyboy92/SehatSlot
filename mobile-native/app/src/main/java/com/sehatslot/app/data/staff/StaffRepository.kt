package com.sehatslot.app.data.staff

import com.sehatslot.app.data.dto.ApiErrorBody
import kotlinx.serialization.json.Json
import retrofit2.Response

class StaffRepository(private val api: StaffApi) {

    suspend fun getPayments(status: String): Result<List<PaymentReviewDto>> = call { api.getPayments(status) }.map { it.payments }

    suspend fun decidePayment(id: Int, approve: Boolean, note: String, receivedAmount: Int?, verifiedInProvider: Boolean?): Result<Unit> =
        call { api.decidePayment(id, PaymentDecisionRequest(if (approve) "approve" else "reject", note, receivedAmount, verifiedInProvider)) }.map { }

    suspend fun getSubscriptions(status: String): Result<List<SubscriptionReviewDto>> = call { api.getSubscriptions(status) }.map { it.subscriptions }

    suspend fun decideSubscription(id: Int, approve: Boolean, verifiedAmount:Int?=null): Result<Unit> =
        call { api.decideSubscription(id, SubscriptionDecisionRequest(if (approve) "approve" else "reject", verifiedAmount)) }.map { }

    suspend fun getRefunds(status: String): Result<List<RefundViewDto>> = call { api.getRefunds(status) }.map { it.refunds }

    suspend fun getReports(from: String?, to: String?): Result<ReportsResponse> = call { api.getReports(from, to) }

    private suspend fun <T> call(block: suspend () -> Response<T>): Result<T> =
        runCatching { block() }.fold(
            onSuccess = { r -> r.body()?.takeIf { r.isSuccessful }?.let { Result.success(it) } ?: Result.failure(Exception(errorMessage(r))) },
            onFailure = { Result.failure(Exception("Could not reach SehatSlot. Check your internet connection and try again.")) },
        )

    private val errorJson = Json { ignoreUnknownKeys = true }

    private fun <T> errorMessage(resp: Response<T>): String {
        val raw = resp.errorBody()?.string()
        val parsed = raw?.let { runCatching { errorJson.decodeFromString(ApiErrorBody.serializer(), it) }.getOrNull() }
        return parsed?.error ?: "Something went wrong (HTTP ${resp.code()}). Please try again."
    }
}
