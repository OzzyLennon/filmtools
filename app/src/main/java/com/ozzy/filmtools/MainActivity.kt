package com.ozzylennon.filmtools

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.AudioAttributes
import android.media.SoundPool
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.JsResult
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import java.io.ByteArrayOutputStream
import java.io.IOException

private const val MAX_JSON_BYTES = 16 * 1024 * 1024

// Keep the export across rotations without putting a multi-MiB string in savedInstanceState.
class DocumentState : ViewModel() {
    var pendingExport: String? = null
}

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var meter: CameraMeter
    private var meterId = 0
    private var permissionPending = false
    private var foreground = false
    private val cameraPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        permissionPending = false
        if (meterId != 0) {
            if (granted) resumeMeter() else meterEvent("denied")
        }
    }

    private fun meterEvent(status: String, value: Double = 0.0) {
        if (meterId == 0 || isDestroyed || isFinishing) return
        webView.evaluateJavascript("window.onMeterEvent?.($meterId, '$status', $value)", null)
    }

    private fun resumeMeter() {
        if (meterId == 0 || permissionPending || !foreground) return
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            meter.start()
        } else meterEvent("denied")
    }

    override fun onPostResume() {
        super.onPostResume()
        foreground = true
        resumeMeter()
    }

    override fun onPause() {
        foreground = false
        meter.stop()
        meterEvent("paused")
        super.onPause()
    }

    private val timerObserver: (Long, Long) -> Unit = { remaining, total ->
        webView.evaluateJavascript("window.onTimerChanged?.($remaining, $total)", null)
    }

    private val documents by lazy { ViewModelProvider(this)[DocumentState::class.java] }
    @Volatile private var openedDocument: String? = null
    private val saveDocument = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val text = documents.pendingExport
        documents.pendingExport = null
        val uri = result.data?.data ?: return@registerForActivityResult
        if (result.resultCode != RESULT_OK) return@registerForActivityResult
        Thread {
            val saved = runCatching {
                requireNotNull(text)
                requireNotNull(contentResolver.openOutputStream(uri, "wt")).bufferedWriter().use { it.write(text) }
            }.isSuccess
            postFileResult("window.onFileSaved?.($saved)")
        }.start()
    }

    private val openDocument = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) Thread {
            var oversized = false
            openedDocument = runCatching {
                val bytes = ByteArrayOutputStream()
                requireNotNull(contentResolver.openInputStream(uri)).use { stream ->
                    val chunk = ByteArray(8192)
                    while (true) {
                        val size = stream.read(chunk)
                        if (size < 0) break
                        if (bytes.size() + size > MAX_JSON_BYTES) {
                            oversized = true
                            throw IOException("File too large")
                        }
                        bytes.write(chunk, 0, size)
                    }
                }
                bytes.toString("UTF-8")
            }.getOrNull()
            postFileResult("window.onFileOpened?.(null, $oversized)")
        }.start()
    }

    private fun postFileResult(script: String) {
        runOnUiThread { if (!isDestroyed && !isFinishing) webView.evaluateJavascript(script, null) }
    }

    // SoundPool for low-latency audio playback (e.g., dial tick)
    private lateinit var soundPool: SoundPool
    private var tickSoundId: Int = 0
    @Volatile private var isSoundLoaded: Boolean = false

    inner class WebAppInterface(private val mContext: Context) {
        private var insetsController: WindowInsetsControllerCompat? = null

        init {
            window?.let {
                insetsController = WindowCompat.getInsetsController(it, it.decorView)
            }
        }

        @JavascriptInterface
        fun keepScreenOn(enable: Boolean) {
            runOnUiThread {
                if (enable) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                }
            }
        }

        @JavascriptInterface
        fun setSystemUITheme(theme: String) {
            runOnUiThread {
                val controller = insetsController ?: return@runOnUiThread
                val isDark = theme == "dark" || theme == "timer"
                val background = when (theme) {
                    "timer" -> Color.BLACK
                    "dark" -> Color.rgb(16, 17, 17)
                    else -> Color.rgb(242, 241, 236)
                }
                (webView.parent as? View)?.setBackgroundColor(background)
                // isAppearanceLightStatusBars 为 true 时，状态栏图标为深色；false 为浅色
                controller.isAppearanceLightStatusBars = !isDark
                controller.isAppearanceLightNavigationBars = !isDark
            }
        }

        @JavascriptInterface
        fun vibrate(duration: Int) {
            VibrationHelper.vibrate(mContext, duration)
        }

        @JavascriptInterface
        fun startMeter(id: Int) {
            runOnUiThread {
                if (id <= 0 || isDestroyed || isFinishing || !foreground) return@runOnUiThread
                meter.stop()
                meterId = id
                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    resumeMeter()
                } else if (!permissionPending) {
                    permissionPending = true
                    cameraPermission.launch(Manifest.permission.CAMERA)
                }
            }
        }

        @JavascriptInterface
        fun positionMeter(id: Int, x: Double, y: Double, width: Double, height: Double, spot: Boolean) {
            runOnUiThread {
                if (meterId != id || id <= 0 || isDestroyed) return@runOnUiThread
                if (x !in 0.0..1.0 || y !in 0.0..1.0 || width !in 0.0..1.0 || height !in 0.0..1.0 ||
                    x + width > 1.001 || y + height > 1.001) return@runOnUiThread
                meter.position(webView, x, y, width, height, spot)
            }
        }

        @JavascriptInterface
        fun stopMeter(id: Int) {
            runOnUiThread {
                if (meterId == id) {
                    meterId = 0
                    meter.stop()
                }
            }
        }

        @JavascriptInterface
        fun startTimerMillis(durationMs: Long): Boolean = startCountdown(durationMs, null)

        @JavascriptInterface
        fun startSchedule(json: String): Boolean {
            if (json.length > 16000) return false
            val schedule = TimerPlan.parse(json) ?: return false
            return startCountdown(schedule.total, json)
        }

        @JavascriptInterface
        fun saveDocument(name: String, data: String) {
            if (name !in setOf("curve.json", "FilmTools.json", "FilmTools-rolls.csv")) return
            runOnUiThread {
                documents.pendingExport = data
                this@MainActivity.saveDocument.launch(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = if (name.endsWith(".csv")) "text/csv" else "application/json"
                    putExtra(Intent.EXTRA_TITLE, name)
                })
            }
        }

        @JavascriptInterface
        fun openDocument() {
            runOnUiThread { this@MainActivity.openDocument.launch(arrayOf("application/json", "text/plain")) }
        }

        // Transfer JSON as a string rather than encoding the whole file as executable JS.
        @JavascriptInterface
        fun takeDocument(): String = openedDocument.orEmpty().also { openedDocument = null }

        @JavascriptInterface
        fun viewSource(url: String) {
            val uri = url.toUri()
            if (uri.scheme == "https") runOnUiThread {
                runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
            }
        }

        private fun startCountdown(durationMs: Long, plan: String?): Boolean {
            if (durationMs !in 1000L..TimerService.MAX_DURATION_MS) return false
            val intent = Intent(mContext, TimerService::class.java).apply {
                action = TimerService.ACTION_START
                putExtra(TimerService.EXTRA_DURATION_MS, durationMs)
                putExtra(TimerService.EXTRA_PLAN, plan)
            }
            return try {
                ContextCompat.startForegroundService(mContext, intent)
                true
            } catch (e: IllegalStateException) {
                android.util.Log.w("FilmTools", "Could not start exposure timer", e)
                false
            }
        }

        @JavascriptInterface
        fun syncTimer() {
            runOnUiThread { TimerService.sync() }
        }

        @JavascriptInterface
        fun stopTimerService() {
            val intent = Intent(mContext, TimerService::class.java).apply {
                action = TimerService.ACTION_STOP
            }
            mContext.startService(intent)
        }
        @JavascriptInterface
        fun playTickSound(): Boolean =
            isSoundLoaded && soundPool.play(tickSoundId, 0.8f, 0.8f, 1, 0, 1.0f) != 0
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val audioAttributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_GAME) // Best for low-latency feedback
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        soundPool = SoundPool.Builder()
            .setMaxStreams(10) // More streams for fast scrolling
            .setAudioAttributes(audioAttributes)
            .build()

        soundPool.setOnLoadCompleteListener { _, _, status ->
            if (status == 0) {
                isSoundLoaded = true
            }
        }
        tickSoundId = soundPool.load(this, R.raw.tick, 1)

        requestNotificationPermission()

        WindowCompat.setDecorFitsSystemWindows(window, false)

        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.webview)
        meter = CameraMeter(findViewById(R.id.meter_preview), ::meterEvent)
        ViewCompat.setOnApplyWindowInsetsListener(webView) { view, insets ->
            val edge = insets.getInsets(WindowInsetsCompat.Type.systemBars() or
                WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            val layout = view.layoutParams as android.view.ViewGroup.MarginLayoutParams
            layout.setMargins(edge.left, edge.top, edge.right, edge.bottom)
            view.layoutParams = layout
            WindowInsetsCompat.CONSUMED
        }
        webView.webChromeClient = object : WebChromeClient() {
            override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult): Boolean {
                AlertDialog.Builder(this@MainActivity)
                    .setTitle(R.string.app_name)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok) { _, _ -> result.confirm() }
                    .setNegativeButton(android.R.string.cancel) { _, _ -> result.cancel() }
                    .setOnCancelListener { result.cancel() }
                    .show()
                return true
            }
        }

        val webSettings = webView.settings
        webSettings.javaScriptEnabled = true
        webSettings.domStorageEnabled = true

        webView.addJavascriptInterface(WebAppInterface(this), "Android")

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .setDomain("appassets.androidplatform.net")
            .build()

        webView.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                request.url.host != "appassets.androidplatform.net"
        }

        TimerService.observer = timerObserver
        webView.loadUrl("https://appassets.androidplatform.net/assets/index.html")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript("window.goBackInApp?.()") { handled ->
                    if (handled != "true") moveTaskToBack(true)
                }
            }
        })
    }

    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(
                    this,
                    Manifest.permission.POST_NOTIFICATIONS
                ) != PackageManager.PERMISSION_GRANTED
            ) {
                ActivityCompat.requestPermissions(
                    this,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    101
                )
            }
        }
    }

    override fun onDestroy() {
        meterId = 0
        meter.stop()
        if (TimerService.observer === timerObserver) TimerService.observer = null
        webView.removeJavascriptInterface("Android")
        webView.destroy()
        soundPool.release()
        super.onDestroy()
    }
}
