package com.wallflash

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.view.Choreographer
import android.view.Surface
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.exp
import kotlin.math.sqrt

internal class WallpaperTilt(
    context: Context,
    private val rotation: () -> Int,
    private val redraw: () -> Unit,
) : SensorEventListener {
    private val manager = context.getSystemService(SensorManager::class.java)
    private val choreographer = Choreographer.getInstance()
    private val orientation = FloatArray(9)
    private val neutral = FloatArray(9)
    private var sensor: Sensor? = null
    private var lastRotation = -1
    private var neutralPitch = 0f
    private var neutralRoll = 0f
    private var targetX = 0f
    private var targetY = 0f
    private var framePending = false
    private var lastFrame = 0L
    private val frame = Choreographer.FrameCallback(::animate)
    var x = 0f
        private set
    var y = 0f
        private set

    fun setActive(active: Boolean) {
        if (active == (sensor != null)) return
        if (active) {
            val sensors = manager ?: return
            for (type in SENSOR_TYPES) {
                val candidate = sensors.getDefaultSensor(type) ?: continue
                if (sensors.registerListener(this, candidate, 16_667)) {
                    sensor = candidate
                    return
                }
            }
        } else {
            manager?.unregisterListener(this)
            sensor = null
            choreographer.removeFrameCallback(frame)
            framePending = false
            lastRotation = -1
            lastFrame = 0L
            targetX = 0f
            targetY = 0f
            x = 0f
            y = 0f
        }
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (event.sensor != sensor) return
        val displayRotation = rotation()
        val recalibrate = displayRotation != lastRotation
        when (event.sensor.type) {
            Sensor.TYPE_GAME_ROTATION_VECTOR, Sensor.TYPE_ROTATION_VECTOR -> {
                SensorManager.getRotationMatrixFromVector(orientation, event.values)
                if (recalibrate) orientation.copyInto(neutral)

                // Project the current screen normal onto the axes of the original pose.
                // This measures tilt relative to how the user holds the phone.
                val forward = normalAlongNeutralAxis(2)
                setTarget(
                    atan2(normalAlongNeutralAxis(0), forward),
                    atan2(normalAlongNeutralAxis(1), forward),
                    displayRotation,
                )
            }
            else -> {
                val (gx, gy, gz) = event.values
                val roll = atan2(gx, sqrt(gy * gy + gz * gz))
                val pitch = atan2(gy, gz)
                if (recalibrate) {
                    neutralRoll = roll
                    neutralPitch = pitch
                }
                var pitchDelta = pitch - neutralPitch
                if (pitchDelta > PI) pitchDelta -= 2 * PI
                if (pitchDelta < -PI) pitchDelta += 2 * PI
                setTarget(neutralRoll - roll, -pitchDelta, displayRotation)
            }
        }
        lastRotation = displayRotation
        requestFrame()
    }

    private fun normalAlongNeutralAxis(axis: Int) =
        neutral[axis] * orientation[2] +
            neutral[axis + 3] * orientation[5] +
            neutral[axis + 6] * orientation[8]

    private fun setTarget(horizontal: Float, vertical: Float, rotation: Int) {
        val (screenX, screenY) = when (rotation) {
            Surface.ROTATION_90 -> vertical to horizontal
            Surface.ROTATION_180 -> -horizontal to vertical
            Surface.ROTATION_270 -> -vertical to -horizontal
            else -> horizontal to -vertical
        }
        targetX = (screenX / FULL_TILT).coerceIn(-1f, 1f)
        targetY = (screenY / FULL_TILT).coerceIn(-1f, 1f)
    }

    private fun requestFrame() {
        if (framePending || (abs(targetX - x) < EPSILON && abs(targetY - y) < EPSILON)) return
        framePending = true
        choreographer.postFrameCallback(frame)
    }

    private fun animate(frameTime: Long) {
        framePending = false
        if (sensor == null) return
        val elapsed = if (lastFrame == 0L) 16.67f else (frameTime - lastFrame) / 1_000_000f
        val blend = 1f - exp(-elapsed.coerceIn(0f, 40f) / 75f)
        x += (targetX - x) * blend
        y += (targetY - y) * blend
        redraw()
        requestFrame()
        lastFrame = if (framePending) frameTime else 0L
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    private companion object {
        val SENSOR_TYPES = intArrayOf(
            Sensor.TYPE_GAME_ROTATION_VECTOR, Sensor.TYPE_ROTATION_VECTOR,
            Sensor.TYPE_GRAVITY, Sensor.TYPE_ACCELEROMETER,
        )
        const val PI = kotlin.math.PI.toFloat()
        const val FULL_TILT = PI / 10f
        const val EPSILON = 0.004f
    }
}
