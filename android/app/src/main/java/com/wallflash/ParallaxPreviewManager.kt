package com.wallflash

import android.graphics.Canvas
import android.view.Surface
import android.view.View
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import java.io.File
import java.util.concurrent.Future

internal class ParallaxPreviewManager : SimpleViewManager<ParallaxPreview>() {
    override fun getName() = "WallFlashParallaxPreview"

    override fun createViewInstance(context: ThemedReactContext) = ParallaxPreview(context)

    @ReactProp(name = "imagePath")
    fun setImagePath(view: ParallaxPreview, path: String?) = view.setImagePath(path)

    @ReactProp(name = "active", defaultBoolean = false)
    fun setActive(view: ParallaxPreview, active: Boolean) = view.setActive(active)
}

internal class ParallaxPreview(context: ThemedReactContext) : View(context) {
    private val tilt = WallpaperTilt(context, { display?.rotation ?: Surface.ROTATION_0 }, ::invalidate)
    private var image: ParallaxImage? = null
    private var path: String? = null
    private var loading: Future<*>? = null
    private var revision = 0
    private var active = false

    fun setImagePath(newPath: String?) {
        if (path == newPath) return
        path = newPath
        clearImage()
        if (isAttachedToWindow) loadImage()
    }

    fun setActive(active: Boolean) {
        this.active = active
        updateTilt()
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        loadImage()
    }

    override fun onDetachedFromWindow() {
        clearImage()
        super.onDetachedFromWindow()
    }

    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(visibility)
        updateTilt()
        if (visibility == VISIBLE) invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        image?.draw(canvas, width, height, tilt.x, tilt.y)
    }

    private fun loadImage() {
        val file = path ?: return
        val request = ++revision
        loading = ParallaxImage.load(File(file)) { result ->
            if (request == revision) {
                image = result
                updateTilt()
                invalidate()
            }
        }
    }

    private fun clearImage() {
        revision++
        loading?.cancel(false)
        loading = null
        image = null
        tilt.setActive(false)
        invalidate()
    }

    private fun updateTilt() {
        tilt.setActive(active && image != null && isAttachedToWindow && windowVisibility == VISIBLE)
    }
}
