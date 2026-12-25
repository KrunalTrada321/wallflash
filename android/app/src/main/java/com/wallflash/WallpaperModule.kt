package com.wallflash

import android.app.Activity
import android.app.WallpaperManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Rect
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import java.io.File
import java.io.IOException
import java.util.concurrent.Executors

class WallpaperModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

    private val worker = Executors.newSingleThreadExecutor()
    private var liveWallpaperPromise: Promise? = null

    private val activityListener = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            if (requestCode != LIVE_WALLPAPER_REQUEST) return
            finishLiveWallpaper(resultCode == Activity.RESULT_OK, null)
        }
    }

    init {
        context.addActivityEventListener(activityListener)
    }

    override fun getName() = "WallFlashWallpaper"

    override fun invalidate() {
        context.removeActivityEventListener(activityListener)
        worker.shutdown()
        super.invalidate()
    }

    @ReactMethod
    fun setImageWallpaper(source: String, target: String, promise: Promise) {
        worker.execute {
            try {
                val flags = when (target) {
                    "home" -> WallpaperManager.FLAG_SYSTEM
                    "lock" -> WallpaperManager.FLAG_LOCK
                    "both" -> WallpaperManager.FLAG_SYSTEM or WallpaperManager.FLAG_LOCK
                    else -> throw IllegalArgumentException("Unknown wallpaper destination.")
                }
                val manager = wallpaperManager()
                val file = File.createTempFile("wallpaper-image-", null, context.cacheDir)
                try {
                    copyWallpaperSource(context.contentResolver, source, file)
                    val bitmap = createPortraitWallpaper(context, file)
                    try {
                        val crop = Rect(0, 0, bitmap.width, bitmap.height)
                        if (manager.setBitmap(bitmap, crop, true, flags) == 0) {
                            throw IOException("Android could not apply this wallpaper.")
                        }
                    } finally {
                        bitmap.recycle()
                    }
                } finally {
                    file.delete()
                }
                promise.resolve(null)
            } catch (error: Exception) {
                promise.reject("SET_WALLPAPER_FAILED", error.message, error)
            }
        }
    }

    @ReactMethod
    fun prepareParallaxImage(source: String, promise: Promise) {
        worker.execute {
            var input: File? = null
            var output: File? = null
            try {
                val imageFile = File.createTempFile("wallpaper-source-", null, context.cacheDir)
                input = imageFile
                copyWallpaperSource(context.contentResolver, source, imageFile)
                val preview = File.createTempFile("wallpaper-3d-", ".png", context.cacheDir)
                output = preview
                val bitmap = decodeWallpaper(imageFile, pixelLimit = 4_000_000L, maxDimension = 3072)
                try {
                    val written = preview.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
                    check(written) {
                        "Could not prepare the 3D image."
                    }
                } finally {
                    bitmap.recycle()
                }
                promise.resolve(preview.absolutePath)
            } catch (error: Exception) {
                output?.delete()
                promise.reject("PARALLAX_PREPARATION_FAILED", error.message, error)
            } finally {
                input?.delete()
            }
        }
    }

    @ReactMethod
    fun setParallaxWallpaper(path: String, promise: Promise) {
        startLiveWallpaper(path, promise, parallax = true)
    }

    @ReactMethod
    fun setVideoWallpaper(source: String, promise: Promise) {
        startLiveWallpaper(source, promise)
    }

    @ReactMethod
    fun pickVideoWallpaper(promise: Promise) {
        startLiveWallpaper(null, promise)
    }

    private fun startLiveWallpaper(source: String?, promise: Promise, parallax: Boolean = false) {
        UiThreadUtil.runOnUiThread {
            if (liveWallpaperPromise != null) {
                promise.reject("WALLPAPER_BUSY", "A live wallpaper preview is already in progress.")
                return@runOnUiThread
            }
            liveWallpaperPromise = promise
            try {
                wallpaperManager()
                check(context.packageManager.hasSystemFeature(PackageManager.FEATURE_LIVE_WALLPAPER)) {
                    "This device does not support live wallpapers."
                }
                val activity = currentActivity
                    ?: throw IllegalStateException("Open WallFlash to set a live wallpaper.")
                val intent = Intent(activity, VideoWallpaperActivity::class.java).apply {
                    putExtra(VideoWallpaperActivity.SOURCE, source)
                    putExtra(VideoWallpaperActivity.PARALLAX, parallax)
                }
                activity.startActivityForResult(intent, LIVE_WALLPAPER_REQUEST)
            } catch (error: Exception) {
                finishLiveWallpaper(false, error.message ?: "Could not open the live wallpaper picker.")
            }
        }
    }

    private fun finishLiveWallpaper(applied: Boolean, error: String?) {
        val promise = liveWallpaperPromise ?: return
        liveWallpaperPromise = null
        if (error != null) {
            promise.reject("LIVE_WALLPAPER_FAILED", error)
        } else {
            promise.resolve(applied)
        }
    }

    private fun wallpaperManager(): WallpaperManager {
        val manager = WallpaperManager.getInstance(context)
        check(manager.isWallpaperSupported && manager.isSetWallpaperAllowed) {
            "This device does not allow wallpaper changes."
        }
        return manager
    }

    private companion object {
        const val LIVE_WALLPAPER_REQUEST = 8101
    }
}
