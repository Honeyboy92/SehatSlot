package com.sehatslot.app.data.discovery

import kotlinx.serialization.Serializable

@Serializable
data class HospitalRefDto(
    val id: Int, val name: String, val type: String, val location: String? = null,
    val address: String? = null, val phone: String? = null, val fee: Int? = null, val tokenBase: Int? = null,
)

@Serializable
data class ScheduleBreakDto(val start: String, val end: String)

@Serializable
data class ScheduleDto(
    val id: Int, val hospitalId: Int, val day: Int, val start: String, val end: String,
    val maxTokens: Int, val slotMinutes: Int, val breaks: List<ScheduleBreakDto> = emptyList(),
)

@Serializable
data class NextAvailableDto(val date: String, val time: String, val hospitalId: Int? = null)

@Serializable
data class AvailableOnDateDto(val available: Int, val byHospital: Map<String, Int> = emptyMap())

@Serializable
data class DoctorSummaryDto(
    val id: Int,
    val doctorCode: String,
    val fullName: String,
    val profilePicture: String? = null,
    val specialization: String,
    val qualifications: String,
    val experienceYears: Int,
    val isSurgeon: Boolean,
    val featured: Boolean = false,
    val bio: String? = null,
    val consultationFee: Int,
    val minFee: Int? = null,
    val maxFee: Int? = null,
    val hospitals: List<HospitalRefDto> = emptyList(),
    val schedules: List<ScheduleDto> = emptyList(),
    val nextAvailable: NextAvailableDto? = null,
    val availableOnDate: AvailableOnDateDto? = null,
)

@Serializable
data class DoctorsResponse(val doctors: List<DoctorSummaryDto>)

@Serializable
data class DoctorDetailResponse(val doctor: DoctorSummaryDto)

@Serializable
data class SpecializationsResponse(val specializations: List<String>)

@Serializable
data class DoctorDayDto(val date: String, val hasSchedule: Boolean, val available: Int, val total: Int)

@Serializable
data class DoctorDaysResponse(val days: List<DoctorDayDto>)

/** Mirrors slots.ts's Slot interface exactly: state is one of available/booked/held/past/full/blocked,
 * and `available` is the server's own precomputed "state == available" check - the client must not
 * re-derive bookability from the state string itself. */
@Serializable
data class SlotDto(
    val time: String,
    val end: String,
    val durationMinutes: Int,
    val scheduleId: Int,
    val state: String,
    val available: Boolean,
)

/** Mirrors computeAvailability's response shape from server/src/slots.ts - tokensAvailable/tokensTotal
 * are the extra fields public.ts adds specifically for this GET /doctors/:id/availability endpoint. */
@Serializable
data class DayAvailabilityResponse(
    val date: String? = null,
    val slots: List<SlotDto> = emptyList(),
    val available: Int = 0,
    val capacityTotal: Int = 0,
    val capacityBooked: Int = 0,
    val tokensTotal: Int = 0,
    val tokensAvailable: Int = 0,
)
