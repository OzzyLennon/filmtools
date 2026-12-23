package com.ozzylennon.filmtools

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MeterReadingTest {
    @Test fun normalizesSensitivityAndOpticalAttenuation() {
        assertEquals(12.0, ev100(15_625_000, 100, 8f, null, null)!!, 1e-8)
        assertEquals(11.0, ev100(15_625_000, 200, 8f, 100, 0f)!!, 1e-8)
        assertEquals(10.0, ev100(15_625_000, 200, 8f, 200, 0f)!!, 1e-8)
        assertEquals(12.0, ev100(15_625_000, 200, 8f, 200, 2f)!!, 1e-8)
    }

    @Test fun rejectsMissingOrInvalidMetadata() {
        assertNull(ev100(null, 100, 2f, null, null))
        assertNull(ev100(0, 100, 2f, null, null))
        assertNull(ev100(1000, null, 2f, null, null))
        assertNull(ev100(1000, 100, null, null, null))
        assertNull(ev100(1000, 100, Float.NaN, null, null))
        assertNull(ev100(1000, 100, 2f, 0, null))
    }

    @Test fun requiresFreshSamplesAfterBrightnessChangeOrAeSearch() {
        val filter = MeterReading()
        assertNull(filter.sample(10.0))
        assertNull(filter.sample(10.1))
        assertEquals(10.021, filter.sample(10.0)!!, 0.00001)
        assertNull(filter.sample(13.0))
        assertNull(filter.sample(null))
        assertNull(filter.sample(13.0))
        assertNull(filter.sample(13.0))
        assertEquals(13.0, filter.sample(13.0)!!, 0.00001)
    }
}
