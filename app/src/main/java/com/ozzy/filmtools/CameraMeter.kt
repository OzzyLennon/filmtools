package com.ozzylennon.filmtools

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.SurfaceTexture
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.CaptureResult
import android.hardware.camera2.TotalCaptureResult
import android.hardware.camera2.params.MeteringRectangle
import android.hardware.display.DisplayManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Size
import android.view.Surface
import android.view.TextureView
import android.view.View
import android.widget.FrameLayout
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** A native preview over the dialog's viewfinder. Only readings cross the WebView bridge. */
internal class CameraMeter(
    private val holder: FrameLayout,
    private val report: (String, Double) -> Unit
) {
    private val context = holder.context
    private val handler = Handler(Looper.getMainLooper())
    private var feed: Feed? = null
    private var spot = false

    fun position(web: View, x: Double, y: Double, w: Double, h: Double, useSpot: Boolean) {
        holder.translationX = web.x + (x * web.width).toFloat()
        holder.translationY = web.y + (y * web.height).toFloat()
        val params = holder.layoutParams
        params.width = max(1, (w * web.width).roundToInt())
        params.height = max(1, (h * web.height).roundToInt())
        holder.layoutParams = params
        if (spot != useSpot) {
            spot = useSpot
            feed?.configure()
        }
    }

    fun start() {
        if (feed != null) return
        report("opening", 0.0)
        val next = Feed()
        feed = next
        holder.addView(next.texture)
        holder.addView(next.guide)
        holder.visibility = View.VISIBLE
    }

    fun stop() {
        val current = feed ?: return
        feed = null
        current.close()
        holder.visibility = View.GONE
        holder.removeAllViews()
    }

    // Each opening owns its callbacks. Late callbacks cannot replace a newly opened camera.
    private inner class Feed : TextureView.SurfaceTextureListener, DisplayManager.DisplayListener {
        private val displays = context.getSystemService(DisplayManager::class.java)
        private var previewRotation = 0
        val texture = TextureView(context).apply { surfaceTextureListener = this@Feed }
        private var guideSize = 0f
        val guide = object : View(context) {
            private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
            override fun onDraw(canvas: Canvas) {
                if (guideSize <= 0f) return
                val x = width / 2f
                val y = height / 2f
                val r = guideSize / 2
                val dp = resources.displayMetrics.density
                for (outline in listOf(true, false)) {
                    paint.color = if (outline) 0x80000000.toInt() else Color.WHITE
                    paint.strokeWidth = dp * if (outline) 2.5f else 1.2f
                    canvas.drawRoundRect(x-r, y-r, x+r, y+r, 5*dp, 5*dp, paint)
                    canvas.drawLine(x-4*dp, y, x+4*dp, y, paint)
                    canvas.drawLine(x, y-4*dp, x, y+4*dp, paint)
                }
            }
        }
        private lateinit var characteristics: CameraCharacteristics
        private lateinit var size: Size
        private var surface: Surface? = null
        private var device: CameraDevice? = null
        private var session: CameraCaptureSession? = null
        private var revision = 0
        private var regions = false
        private val timeout = Runnable { fail("unavailable") }

        private fun fail(status: String) {
            if (feed !== this) return
            stop()
            report(status, 0.0)
        }

        fun close() {
            handler.removeCallbacks(timeout)
            displays.unregisterDisplayListener(this)
            texture.surfaceTextureListener = null
            session?.close()
            device?.close()
            surface?.release()
        }

        override fun onSurfaceTextureAvailable(buffer: SurfaceTexture, width: Int, height: Int) {
            if (feed !== this) return
            if (context.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                fail("denied")
                return
            }
            try {
                val cameras = context.getSystemService(CameraManager::class.java)
                val id = cameras.cameraIdList.firstOrNull {
                    cameras.getCameraCharacteristics(it)[CameraCharacteristics.LENS_FACING] ==
                        CameraCharacteristics.LENS_FACING_BACK
                } ?: return fail("unsupported")
                characteristics = cameras.getCameraCharacteristics(id)
                val sizes = characteristics[CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP]
                    ?.getOutputSizes(SurfaceTexture::class.java) ?: return fail("unsupported")
                size = sizes.filter { it.width <= 1280 && it.height <= 960 }
                    .maxByOrNull { it.width * it.height } ?: sizes.minBy { it.width * it.height }
                regions = (characteristics[CameraCharacteristics.CONTROL_MAX_REGIONS_AE] ?: 0) > 0 &&
                    characteristics[CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE] != null
                buffer.setDefaultBufferSize(size.width, size.height)
                surface = Surface(buffer)
                displays.registerDisplayListener(this, handler)
                handler.postDelayed(timeout, 9000)
                cameras.openCamera(id, cameraCallback, handler)
            } catch (_: SecurityException) {
                fail("denied")
            } catch (_: Exception) {
                fail("unavailable")
            }
        }

        private val cameraCallback = object : CameraDevice.StateCallback() {
            @Suppress("DEPRECATION") // The Surface-based overload supports API 24.
            override fun onOpened(camera: CameraDevice) {
                if (feed !== this@Feed) return camera.close()
                device = camera
                try {
                    camera.createCaptureSession(listOf(requireNotNull(surface)), sessionCallback, handler)
                } catch (_: Exception) {
                    fail("unavailable")
                }
            }
            override fun onDisconnected(camera: CameraDevice) {
                camera.close()
                fail("unavailable")
            }
            override fun onError(camera: CameraDevice, error: Int) = onDisconnected(camera)
        }

        private val sessionCallback = object : CameraCaptureSession.StateCallback() {
            override fun onConfigured(configured: CameraCaptureSession) {
                if (feed !== this@Feed) return configured.close()
                session = configured
                configure()
            }
            override fun onConfigureFailed(session: CameraCaptureSession) = fail("unavailable")
        }

        override fun onDisplayAdded(displayId: Int) = Unit
        override fun onDisplayRemoved(displayId: Int) = Unit

        override fun onDisplayChanged(displayId: Int) {
            // Opposite landscape orientations have identical bounds, so no texture resize fires.
            val display = texture.display ?: return
            if (feed === this && session != null && display.displayId == displayId &&
                display.rotation != previewRotation && texture.width > 0 && texture.height > 0) {
                transform()
            }
        }

        // TextureView already accounts for sensor orientation. Rotate for display and center-crop.
        private fun transform(): Float {
            previewRotation = texture.display?.rotation ?: 0
            val rotation = previewRotation * 90
            val portrait = (characteristics[CameraCharacteristics.SENSOR_ORIENTATION] ?: 0) % 180 != 0
            val w = (if (portrait) size.height else size.width).toFloat()
            val h = (if (portrait) size.width else size.height).toFloat()
            val vw = texture.width.toFloat()
            val vh = texture.height.toFloat()
            val scale = if (rotation % 180 == 0) max(vw/w, vh/h) else max(vw/h, vh/w)
            texture.setTransform(Matrix().apply {
                setScale(w*scale/vw, h*scale/vh, vw/2, vh/2)
                postRotate(-rotation.toFloat(), vw/2, vh/2)
            })
            return scale
        }

        private fun region(active: Rect, scale: Float): MeteringRectangle {
            val pixelsPerUnit = scale * max(size.width.toFloat()/active.width(), size.height.toFloat()/active.height())
            val side = (min(texture.width, texture.height) * (if (spot) 0.10f else 0.56f) / pixelsPerUnit)
                .roundToInt().coerceIn(1, min(active.width(), active.height()))
            guideSize = side * pixelsPerUnit
            return MeteringRectangle(active.centerX()-side/2, active.centerY()-side/2, side, side,
                MeteringRectangle.METERING_WEIGHT_MAX)
        }

        fun configure() {
            val capture = session ?: return
            val camera = device ?: return
            if (feed !== this || texture.width == 0 || texture.height == 0) return
            try {
                val scale = transform()
                guideSize = 0f
                val request = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW).apply {
                    addTarget(requireNotNull(surface))
                    set(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_ON)
                    set(CaptureRequest.FLASH_MODE, CaptureRequest.FLASH_MODE_OFF)
                    if (regions) {
                        val active = requireNotNull(characteristics[CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE])
                        set(CaptureRequest.CONTROL_AE_REGIONS, arrayOf(region(active, scale)))
                    }
                }
                guide.invalidate()
                capture.setRepeatingRequest(request.build(), Readings(++revision), handler)
                report(if (regions) "regions" else "auto", 0.0)
            } catch (_: Exception) {
                if (regions) {
                    regions = false
                    configure()
                } else fail("unavailable")
            }
        }

        private inner class Readings(val version: Int) : CameraCaptureSession.CaptureCallback() {
            private val filter = MeterReading()
            private var lastUpdate = 0L
            private var missing = 0
            private val fixedAperture = characteristics[CameraCharacteristics.LENS_INFO_AVAILABLE_APERTURES]?.singleOrNull()

            override fun onCaptureCompleted(session: CameraCaptureSession, request: CaptureRequest, result: TotalCaptureResult) {
                if (feed !== this@Feed || version != revision) return
                handler.removeCallbacks(timeout)
                handler.postDelayed(timeout, 5000)
                val ev = ev100(result[CaptureResult.SENSOR_EXPOSURE_TIME], result[CaptureResult.SENSOR_SENSITIVITY],
                    result[CaptureResult.LENS_APERTURE] ?: fixedAperture,
                    result[CaptureResult.CONTROL_POST_RAW_SENSITIVITY_BOOST], result[CaptureResult.LENS_FILTER_DENSITY])
                if (ev == null && ++missing >= 20) return fail("unsupported")
                if (ev != null) missing = 0
                val ae = result[CaptureResult.CONTROL_AE_STATE]
                val searching = ae == CaptureResult.CONTROL_AE_STATE_SEARCHING ||
                    ae == CaptureResult.CONTROL_AE_STATE_PRECAPTURE || ae == CaptureResult.CONTROL_AE_STATE_INACTIVE
                val stable = filter.sample(if (searching) null else ev)
                val now = SystemClock.elapsedRealtime()
                if (now - lastUpdate < 180) return
                lastUpdate = now
                val status = when {
                    stable == null -> "seeking"
                    ae == CaptureResult.CONTROL_AE_STATE_FLASH_REQUIRED || stable < 3.0 -> "dim"
                    else -> "reading"
                }
                report(status, stable ?: 0.0)
            }
        }

        override fun onSurfaceTextureSizeChanged(buffer: SurfaceTexture, width: Int, height: Int) {
            if (feed !== this || session == null || width == 0 || height == 0) return
            // Only a metering rectangle depends on the crop. Keep camera AE and its samples alive.
            if (regions) configure() else transform()
        }
        override fun onSurfaceTextureUpdated(buffer: SurfaceTexture) = Unit
        override fun onSurfaceTextureDestroyed(buffer: SurfaceTexture): Boolean {
            fail("unavailable")
            return true
        }
    }
}
