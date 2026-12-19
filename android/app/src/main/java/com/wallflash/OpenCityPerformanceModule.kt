package com.wallflash

import android.content.Context
import android.os.Build
import android.os.PowerManager
import android.view.Window
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class OpenCityPerformanceModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context), LifecycleEventListener {
    private var enabled = false
    private var appliedWindow: Window? = null
    private var previousRefreshRate = 0f
    private var previousDisplayMode = 0
    private var sustained = false

    init {
        context.addLifecycleEventListener(this)
    }

    override fun getName() = "OpenCityPerformance"

    @ReactMethod
    fun setEnabled(value: Boolean) {
        context.runOnUiQueueThread {
            enabled = value
            if (value) applySettings() else restoreSettings()
        }
    }

    @Suppress("DEPRECATION")
    private fun applySettings() {
        val activity = currentActivity ?: return
        val window = activity.window
        if (appliedWindow === window) return
        restoreSettings()
        val attributes = window.attributes
        previousRefreshRate = attributes.preferredRefreshRate
        previousDisplayMode = attributes.preferredDisplayModeId
        appliedWindow = window

        // Leave the system's chosen refresh rate alone when it can already deliver 60 Hz or more.
        val display = activity.windowManager.defaultDisplay
        val currentMode = display.mode
        if (currentMode.refreshRate < 59f) {
            val target = display.supportedModes.filter {
                it.physicalWidth == currentMode.physicalWidth &&
                    it.physicalHeight == currentMode.physicalHeight && it.refreshRate >= 59f
            }.minByOrNull { it.refreshRate }
            if (target != null) {
                attributes.preferredDisplayModeId = 0
                attributes.preferredRefreshRate = target.refreshRate
                window.attributes = attributes
            }
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            val power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
            if (power?.isSustainedPerformanceModeSupported == true) {
                window.setSustainedPerformanceMode(true)
                sustained = true
            }
        }
    }

    private fun restoreSettings() {
        val window = appliedWindow ?: return
        val attributes = window.attributes
        attributes.preferredDisplayModeId = previousDisplayMode
        attributes.preferredRefreshRate = previousRefreshRate
        window.attributes = attributes
        if (sustained && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            window.setSustainedPerformanceMode(false)
        }
        sustained = false
        appliedWindow = null
    }

    override fun onHostResume() {
        if (enabled) applySettings()
    }

    override fun onHostPause() = restoreSettings()

    override fun onHostDestroy() = restoreSettings()

    override fun invalidate() {
        context.removeLifecycleEventListener(this)
        context.runOnUiQueueThread {
            enabled = false
            restoreSettings()
        }
        super.invalidate()
    }
}
