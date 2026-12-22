package com.ozzylennon.filmtools

import org.json.JSONObject

data class TimerStage(val name: String, val ms: Long, val agitate: Long)
data class StageProgress(val index: Int, val name: String, val left: Long, val stir: Boolean)

data class TimerPlan(
    val stages: List<TimerStage>,
    val sound: Boolean,
    val vibrate: Boolean,
    val cues: Boolean,
    val repeat: Boolean = false
) {
    val total = stages.sumOf { it.ms }

    // Use one monotonic deadline. Slow notifications cannot extend later stages.
    fun progress(remainingMs: Long): StageProgress {
        var elapsed = (total - remainingMs).coerceIn(0, total)
        for ((i, stage) in stages.withIndex()) {
            if (elapsed < stage.ms || i == stages.lastIndex) {
                val seconds = elapsed / 1000
                val stir = remainingMs > 0 && seconds > 0 && stage.agitate > 0 && seconds % stage.agitate == 0L
                return StageProgress(i, stage.name, stage.ms - elapsed, stir)
            }
            elapsed -= stage.ms
        }
        error("Empty timer")
    }

    companion object {
        fun parse(json: String): TimerPlan? = runCatching {
            val data = JSONObject(json)
            val items = data.getJSONArray("stages")
            require(items.length() in 1..30)
            val stages = List(items.length()) { i ->
                val item = items.getJSONObject(i)
                val stage = TimerStage(item.getString("name"), item.getLong("ms"), item.getLong("agitate"))
                require(stage.name.isNotBlank() && stage.name.length <= 80)
                require(stage.ms in 1000L..TimerService.MAX_DURATION_MS && stage.agitate in 0L..((stage.ms-1)/1000))
                stage
            }
            val plan = TimerPlan(
                stages, data.optBoolean("sound", true), data.optBoolean("vibrate", true),
                data.optBoolean("cues"), data.optBoolean("repeat")
            )
            require(plan.total == data.getLong("total") && plan.total <= TimerService.MAX_DURATION_MS)
            plan
        }.getOrNull()
    }
}
