package com.wallflash

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.view.Surface
import kotlin.math.abs

internal class WallpaperTilt(
    context: Context,
    private val rotation: () -> Int,
    private val redraw: () -> Unit,
) : SensorEventListener {
    private val manager = context.getSystemService(SensorManager::class.java)
    private val sensor = manager?.getDefaultSensor(Sensor.TYPE_GRAVITY)
        ?: manager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    private var listening = false
    private var lastRotation = -1
    private var originX = 0f
    private var originY = 0f
    private var filteredX = 0f
    private var filteredY = 0f
    var x = 0f
        private set
    var y = 0f
        private set

    fun setActive(active: Boolean) {
        if (active == listening) return
        if (active) {
            listening = sensor != null && manager?.registerListener(this, sensor, 33_333) == true
        } else {
            manager?.unregisterListener(this)
            listening = false
            lastRotation = -1
            x = 0f
            y = 0f
        }
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (!listening) return
        val currentRotation = rotation()
        val rawX = event.values[0]
        val rawY = event.values[1]
        val screenX = when (currentRotation) {
            Surface.ROTATION_90 -> rawY
            Surface.ROTATION_180 -> -rawX
            Surface.ROTATION_270 -> -rawY
            else -> rawX
        }
        val screenY = when (currentRotation) {
            Surface.ROTATION_90 -> rawX
            Surface.ROTATION_180 -> rawY
            Surface.ROTATION_270 -> -rawX
            else -> -rawY
        }
        if (currentRotation != lastRotation) {
            lastRotation = currentRotation
            originX = screenX
            originY = screenY
            filteredX = 0f
            filteredY = 0f
        }
        val targetX = ((screenX - originX) / 3f).coerceIn(-1f, 1f)
        val targetY = ((screenY - originY) / 3f).coerceIn(-1f, 1f)
        filteredX += (targetX - filteredX) * 0.18f
        filteredY += (targetY - filteredY) * 0.18f
        if (abs(filteredX - x) >= 0.008f || abs(filteredY - y) >= 0.008f) {
            x = filteredX
            y = filteredY
            redraw()
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
}
