package com.ozzylennon.filmtools

import org.junit.Assert.assertEquals
import org.junit.Test

class TimerPlanTest {
    private val plan = TimerPlan(
        stages = listOf(TimerStage("Develop", 4000, 2), TimerStage("Stop", 2000, 0)),
        sound = false, vibrate = false, cues = true
    )

    @Test
    fun progressUsesOneDeadlineAndSwitchesAtExactBoundary() {
        assertEquals(6000L, plan.total)
        assertEquals(StageProgress(0, "Develop", 4000, false), plan.progress(6000))
        assertEquals(StageProgress(0, "Develop", 1, false), plan.progress(2001))
        assertEquals(StageProgress(1, "Stop", 2000, false), plan.progress(2000))
        assertEquals(StageProgress(1, "Stop", 0, false), plan.progress(0))
    }

    @Test
    fun agitationBelongsToOneSecondOfItsOwnStage() {
        assertEquals(false, plan.progress(4001).stir)
        assertEquals(true, plan.progress(4000).stir)
        assertEquals(true, plan.progress(3001).stir)
        assertEquals(false, plan.progress(3000).stir)
        assertEquals(false, plan.progress(2000).stir)
    }

    @Test
    fun delayPreservesFractionalExposureAndClampsLateUpdates() {
        val exposure = plan.copy(stages = listOf(TimerStage("Delay", 3000, 0), TimerStage("Expose", 1400, 0)))
        assertEquals(4400L, exposure.total)
        assertEquals(StageProgress(0, "Delay", 3000, false), exposure.progress(4500))
        assertEquals(StageProgress(1, "Expose", 1400, false), exposure.progress(1400))
        assertEquals(StageProgress(1, "Expose", 0, false), exposure.progress(-10))
    }
}
