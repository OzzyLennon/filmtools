package com.ozzylennon.filmtools

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.CountDownTimer
import android.os.IBinder
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import java.util.Locale

class TimerService : Service() {

    private val alerts = Handler(Looper.getMainLooper())
    private var tone: ToneGenerator? = null
    private var countDownTimer: CountDownTimer? = null
    private lateinit var notificationManager: NotificationManager
    private var wakeLock: PowerManager.WakeLock? = null

    companion object {
        const val CHANNEL_ID = "filmtools_timer_channel"
        const val NOTIFICATION_ID = 1001
        const val ACTION_START = "com.ozzylennon.filmtools.ACTION_START_TIMER"
        const val ACTION_STOP = "com.ozzylennon.filmtools.ACTION_STOP_TIMER"
        const val EXTRA_PLAN = "timerPlan"
        const val EXTRA_DURATION_MS = "durationMs"
        const val MAX_DURATION_MS = 360_000_000L

        // Activity and service run in the same process. All state changes run on the main thread.
        var observer: ((Long, Long) -> Unit)? = null
        private var durationMs = 0L
        private var deadline = 0L

        fun sync() {
            val remaining = (deadline - SystemClock.elapsedRealtime()).coerceAtLeast(0L)
            observer?.invoke(remaining, durationMs)
        }

        private fun publish(total: Long, end: Long) {
            durationMs = total
            deadline = end
            sync()
        }
    }

    override fun onCreate() {
        super.onCreate()
        notificationManager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent == null) {
            stopSelf()
            return START_NOT_STICKY
        }

        val action = intent.action

        if (ACTION_STOP == action) {
            stopCountdown()
            publish(0, 0)
            stopForeground(STOP_FOREGROUND_REMOVE)
            notificationManager.cancel(NOTIFICATION_ID)
            stopSelf()
            return START_NOT_STICKY
        }

        val total = intent.getLongExtra(EXTRA_DURATION_MS, 0L)
        if (action != ACTION_START || total !in 1000L..MAX_DURATION_MS) {
            stopSelf()
            return START_NOT_STICKY
        }

        startForeground(NOTIFICATION_ID, buildNotification(formatTime(total), false))
        val plan = intent.getStringExtra(EXTRA_PLAN)?.let { TimerPlan.parse(it) }
            ?: TimerPlan(listOf(TimerStage(getString(R.string.timer_countdown), total, 0)), true, true, false)
        startCountdown(plan)
        return START_NOT_STICKY
    }

    private fun signal(plan: TimerPlan, duration: Int) {
        if (plan.sound) {
            if (tone == null) tone = runCatching { ToneGenerator(AudioManager.STREAM_MUSIC, 65) }.getOrNull()
            tone?.startTone(ToneGenerator.TONE_PROP_BEEP, duration)
        }
        if (plan.vibrate) VibrationHelper.vibrate(this, duration)
    }

    private fun startCountdown(plan: TimerPlan) {
        val total = plan.total
        var previousStage = 0
        stopCountdown()
        acquireWakeLock(total)
        val end = SystemClock.elapsedRealtime() + total
        publish(total, end)
        countDownTimer = object : CountDownTimer(total, 1000L) {
            override fun onTick(millisUntilFinished: Long) {
                sync()
                val stage = plan.progress(millisUntilFinished)
                val change = stage.index != previousStage
                if (change || stage.stir || (plan.cues && stage.left <= 10000)) {
                    signal(plan, if (change || stage.stir) 350 else 90)
                }
                previousStage = stage.index
                val label = if (stage.stir) getString(R.string.timer_stir) else stage.name
                val content = "$label · ${formatTime(stage.left)}"
                notificationManager.notify(NOTIFICATION_ID, buildNotification(content, false))
            }

            override fun onFinish() {
                countDownTimer = null
                publish(total, 0)
                val repeating = plan.repeat && (plan.sound || plan.vibrate)
                signal(plan, 700)
                releaseWakeLock()
                if (repeating) {
                    // Keep a stop action even when the app is in the background.
                    alerts.postDelayed(object : Runnable {
                        override fun run() {
                            signal(plan, 350)
                            alerts.postDelayed(this, 1500L)
                        }
                    }, 1500L)
                } else {
                    stopForeground(STOP_FOREGROUND_DETACH)
                }
                notificationManager.notify(NOTIFICATION_ID,
                    buildNotification(getString(R.string.timer_complete), true, repeating))
                if (!repeating) stopSelf()
            }
        }.start()
    }

    private fun stopCountdown() {
        alerts.removeCallbacksAndMessages(null)
        countDownTimer?.cancel()
        countDownTimer = null
        releaseWakeLock()
    }

    private fun buildNotification(contentText: String, isComplete: Boolean, repeating: Boolean = false): Notification {
        // Create an intent to bring the app back to foreground when tapped
        val tapIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingTapIntent = PendingIntent.getActivity(
            this, 0, tapIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        // Stop action button
        val stopIntent = Intent(this, TimerService::class.java).apply {
            action = ACTION_STOP
        }
        val pendingStopIntent = PendingIntent.getService(
            this, 1, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val title = getString(if (isComplete) R.string.timer_complete else R.string.timer_countdown)

        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title)
            .setContentText(contentText)
            .setContentIntent(pendingTapIntent)
            .setOngoing(!isComplete || repeating)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)

        if (!isComplete || repeating) {
            builder.addAction(android.R.drawable.ic_media_pause, getString(R.string.timer_stop), pendingStopIntent)
        }

        return builder.build()
    }

    private fun formatTime(millis: Long): String {
        val totalSeconds = (millis + 999) / 1000
        val min = totalSeconds / 60
        val sec = totalSeconds % 60
        return String.format(Locale.getDefault(), "%02d:%02d", min, sec)
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.timer_countdown),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = getString(R.string.timer_channel_description)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
            notificationManager.createNotificationChannel(channel)
        }
    }

    override fun onDestroy() {
        if (countDownTimer != null) publish(0, 0)
        stopCountdown()
        tone?.let { player -> Handler(Looper.getMainLooper()).postDelayed({ player.release() }, 800) }
        tone = null
        super.onDestroy()
    }

    private fun acquireWakeLock(total: Long) {
        val powerManager = getSystemService(POWER_SERVICE) as PowerManager
        wakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "FilmTools::TimerWakeLock").apply {
            acquire(total + 60_000L) // Bounded fallback if completion is delayed.
        }
    }

    private fun releaseWakeLock() {
        wakeLock?.let {
            if (it.isHeld) {
                it.release()
            }
        }
        wakeLock = null
    }

    override fun onBind(intent: Intent?): IBinder? {
        return null
    }
}
