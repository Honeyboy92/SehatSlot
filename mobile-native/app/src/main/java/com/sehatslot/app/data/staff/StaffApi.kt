package com.sehatslot.app.data.staff

import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

interface StaffApi {
    @GET("staff/payments")
    suspend fun getPayments(@Query("status") status: String): Response<PaymentsReviewResponse>

    @POST("staff/payments/{id}/decision")
    suspend fun decidePayment(@Path("id") id: Int, @Body body: PaymentDecisionRequest): Response<OkResponse>

    @GET("staff/subscriptions")
    suspend fun getSubscriptions(@Query("status") status: String): Response<SubscriptionsReviewResponse>

    @POST("staff/subscriptions/{id}/decision")
    suspend fun decideSubscription(@Path("id") id: Int, @Body body: SubscriptionDecisionRequest): Response<OkResponse>

    @GET("staff/refunds")
    suspend fun getRefunds(@Query("status") status: String): Response<RefundsViewResponse>

    @GET("staff/reports")
    suspend fun getReports(@Query("from") from: String?, @Query("to") to: String?): Response<ReportsResponse>
}
