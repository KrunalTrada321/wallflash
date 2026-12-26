package com.wallflash

import android.content.SharedPreferences
import android.hardware.display.DisplayManager
import android.os.Build
import android.service.wallpaper.WallpaperService
import android.util.Log
import android.view.Display
import android.view.Surface
import android.view.SurfaceHolder
import java.util.concurrent.Future

class ParallaxWallpaperService : WallpaperService() {
    override fun onCreateEngine(): Engine = ParallaxEngine()

    private inner class ParallaxEngine : Engine() {
        private val app = this@ParallaxWallpaperService
        private val files = LiveWallpaperFiles(app, LiveWallpaperKind.PARALLAX)
        private val displays = app.getSystemService(DisplayManager::class.java)
        private val tilt = WallpaperTilt(app, ::displayRotation, ::drawFrame)

        private var surface: Surface? = null
        private var image: ParallaxImage? = null
        private var loading: Future<*>? = null
        private var visible = false
        private var revision = 0
        private var requestedImage: Pair<String, String?>? = null
        private val wallpaperChanged = SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
            if (key == files.activeKey && !isPreview && surface != null) loadImage()
        }

        override fun onCreate(holder: SurfaceHolder) {
            super.onCreate(holder)
            setOffsetNotificationsEnabled(false)
            files.preferences.registerOnSharedPreferenceChangeListener(wallpaperChanged)
        }

        override fun onSurfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
            super.onSurfaceChanged(holder, format, width, height)
            surface = holder.surface
            loadImage()
            drawFrame()
        }

        override fun onSurfaceRedrawNeeded(holder: SurfaceHolder) = drawFrame()

        override fun onWallpaperFlagsChanged(which: Int) {
            super.onWallpaperFlagsChanged(which)
            if (!isPreview && surface != null) loadImage()
        }

        override fun onVisibilityChanged(visible: Boolean) {
            this.visible = visible
            if (visible && surface != null) {
                loadImage()
                drawFrame()
            }
            updateTilt()
        }

        override fun onSurfaceDestroyed(holder: SurfaceHolder) {
            surface = null
            clearImage()
            super.onSurfaceDestroyed(holder)
        }

        override fun onDestroy() {
            files.preferences.unregisterOnSharedPreferenceChangeListener(wallpaperChanged)
            surface = null
            clearImage()
            super.onDestroy()
        }

        private fun displayRotation(): Int {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                displayContext?.display?.let { return it.rotation }
            }
            return displays?.getDisplay(Display.DEFAULT_DISPLAY)?.rotation ?: Surface.ROTATION_0
        }

        private fun loadImage() {
            val file = try {
                files.fileForRendering(isPreview)
            } catch (error: Exception) {
                Log.w("ParallaxWallpaper", "Could not open wallpaper image", error)
                return
            }
            val key = file.path to files.preferences.getString(files.activeKey, null)
            if (requestedImage == key || !file.isFile) return
            val request = ++revision
            requestedImage = key
            loading?.cancel(false)
            loading = ParallaxImage.load(file) { result ->
                if (request == revision) {
                    if (result != null) image = result else requestedImage = null
                    updateTilt()
                    drawFrame()
                }
            }
        }

        private fun clearImage() {
            revision++
            loading?.cancel(false)
            loading = null
            requestedImage = null
            image = null
            tilt.setActive(false)
        }

        private fun updateTilt() = tilt.setActive(visible && surface != null && image != null)

        private fun drawFrame() {
            val output = surface ?: return
            val currentImage = image ?: return
            if (!output.isValid) return
            try {
                val canvas = output.lockHardwareCanvas()
                try {
                    currentImage.draw(canvas, canvas.width, canvas.height, tilt.x, tilt.y)
                } finally {
                    output.unlockCanvasAndPost(canvas)
                }
            } catch (error: IllegalStateException) {
                Log.w("ParallaxWallpaper", "Could not draw on the wallpaper surface", error)
            } catch (error: IllegalArgumentException) {
                Log.w("ParallaxWallpaper", "Wallpaper surface is no longer available", error)
            }
        }
    }
}
