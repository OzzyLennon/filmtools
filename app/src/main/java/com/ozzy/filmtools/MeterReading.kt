package com.ozzylennon.filmtools

import kotlin.math.abs
import kotlin.math.log2

// All quantities come from the same auto-exposed frame. No camera-specific defaults.
internal fun ev100(ns: Long?, iso: Int?, aperture: Float?, boost: Int?, ndStops: Float?): Double? {
    if (ns == null || ns <= 0 || iso == null || iso <= 0 ||
        aperture == null || !aperture.isFinite() || aperture <= 0f) return null
    val gain = (boost ?: 100) / 100.0
    val nd = ndStops ?: 0f
    if (gain <= 0 || !nd.isFinite() || nd < 0) return null
    return log2(aperture.toDouble() * aperture * 1e9 / ns * 100 / iso / gain) + nd
}

// Wait for three consistent readings, then suppress minor preview jitter.
internal class MeterReading {
    private var last: Double? = null
    private var count = 0

    fun sample(ev: Double?): Double? {
        if (ev == null || !ev.isFinite()) {
            count = 0
            last = null
            return null
        }
        val previous = last
        if (previous == null || abs(previous - ev) > 0.25) {
            last = ev
            count = 1
        } else {
            last = previous * 0.7 + ev * 0.3
            count++
        }
        return last.takeIf { count >= 3 }
    }
}
