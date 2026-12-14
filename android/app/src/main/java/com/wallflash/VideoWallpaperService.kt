package com.wallflash

import android.content.SharedPreferences
import android.media.MediaPlayer
import android.os.Handler
import android.os.HandlerThread
import android.service.wallpaper.WallpaperService
import android.util.Log
import android.view.Surface
import android.view.SurfaceHolder

class VideoWallpaperService : WallpaperService() {
    override fun onCreateEngine(): Engine = VideoEngine()

    private inner class VideoEngine : Engine() {
        private val files = VideoWallpaperFiles(this@VideoWallpaperService)
        private val renderThread = HandlerThread("WallFlash wallpaper").apply { start() }
        private val playback = Handler(renderThread.looper)
        private var outputSurface: Surface? = null
        private var outputWidth = 0
        private var outputHeight = 0
        private var renderer: WallpaperVideoRenderer? = null
        private var player: MediaPlayer? = null
        private var revision: String? = null
        private var prepared = false
        private var visible = false
        private var firstFrame = false
        private var directPlayback = false
        private val firstFrameTimeout = Runnable {
            if (!firstFrame && player != null) {
                if (directPlayback) {
                    firstFrame = true
                    if (!visible) updatePlayback()
                } else {
                    retryOnWallpaperSurface("No video frames reached the wallpaper surface")
                }
            }
        }
        private val videoChanged = SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
            if (key == VideoWallpaperFiles.ACTIVE_VIDEO && !isPreview) {
                playback.post { updatePlayback() }
            }
        }

        override fun onCreate(surfaceHolder: SurfaceHolder) {
            super.onCreate(surfaceHolder)
            files.preferences.registerOnSharedPreferenceChangeListener(videoChanged)
        }

        override fun onSurfaceChanged(surfaceHolder: SurfaceHolder, format: Int, width: Int, height: Int) {
            super.onSurfaceChanged(surfaceHolder, format, width, height)
            val surface = surfaceHolder.surface
            playback.post {
                if (outputSurface !== surface) {
                    releasePlayer()
                    directPlayback = false
                }
                outputSurface = surface
                outputWidth = width
                outputHeight = height
                renderer?.resize(width, height)
                updatePlayback()
            }
        }

        override fun onVisibilityChanged(visible: Boolean) {
            playback.post {
                this.visible = visible
                updatePlayback()
            }
        }

        override fun onSurfaceDestroyed(surfaceHolder: SurfaceHolder) {
            playback.post {
                outputSurface = null
                releasePlayer()
                directPlayback = false
            }
            super.onSurfaceDestroyed(surfaceHolder)
        }

        override fun onDestroy() {
            files.preferences.unregisterOnSharedPreferenceChangeListener(videoChanged)
            playback.post {
                releasePlayer()
                renderThread.quitSafely()
            }
            super.onDestroy()
        }

        private fun updatePlayback() {
            val surface = outputSurface ?: return
            if (!surface.isValid) return

            val file = try {
                files.videoForPlayback(isPreview)
            } catch (error: Exception) {
                Log.w("VideoWallpaper", "Could not load the selected wallpaper video", error)
                return
            }
            if (!isPreview) {
                val activeRevision = files.preferences.getString(VideoWallpaperFiles.ACTIVE_VIDEO, null)
                if (activeRevision != revision) {
                    releasePlayer()
                    directPlayback = false
                    revision = activeRevision
                }
            }

            val current = player
            if (current != null) {
                if (prepared) {
                    try {
                        // Give the lock screen a first frame even when Android attaches it hidden.
                        val shouldPlay = visible || (!isPreview && !firstFrame)
                        if (shouldPlay && !current.isPlaying) {
                            current.start()
                            if (!firstFrame) playback.postDelayed(firstFrameTimeout, FIRST_FRAME_TIMEOUT_MS)
                        } else if (!shouldPlay && current.isPlaying) {
                            current.pause()
                            playback.removeCallbacks(firstFrameTimeout)
                        }
                    } catch (error: IllegalStateException) {
                        retryOnWallpaperSurface("Could not change wallpaper playback", error)
                    }
                }
                return
            }

            if ((isPreview && !visible) || !file.isFile) return

            val next = MediaPlayer()
            player = next
            try {
                val videoRenderer = if (directPlayback) null else {
                    WallpaperVideoRenderer(
                        surface, playback,
                        onFirstFrame = { if (player === next) frameDisplayed() },
                    ) { error ->
                        if (player === next) retryOnWallpaperSurface("Could not render wallpaper video", error)
                    }
                }
                renderer = videoRenderer
                videoRenderer?.resize(outputWidth, outputHeight)
                next.setDataSource(file.path)
                next.setSurface(videoRenderer?.inputSurface ?: surface)
                if (videoRenderer == null) {
                    next.setVideoScalingMode(MediaPlayer.VIDEO_SCALING_MODE_SCALE_TO_FIT_WITH_CROPPING)
                    next.setOnInfoListener { notified, what, _ ->
                        if (player === notified && what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) {
                            frameDisplayed()
                        }
                        false
                    }
                }
                next.setLooping(true)
                next.setVolume(0f, 0f)
                next.setOnVideoSizeChangedListener { changed, width, height ->
                    if (player === changed) videoRenderer?.setVideoSize(width, height)
                }
                next.setOnPreparedListener {
                    if (player === it) {
                        prepared = true
                        videoRenderer?.setVideoSize(it.videoWidth, it.videoHeight)
                        if (player === it) updatePlayback()
                    }
                }
                next.setOnErrorListener { failed, what, extra ->
                    if (player === failed) retryOnWallpaperSurface("Playback failed ($what, $extra)")
                    true
                }
                next.prepareAsync()
            } catch (error: Exception) {
                retryOnWallpaperSurface("Could not open wallpaper video", error)
            }
        }

        private fun frameDisplayed() {
            firstFrame = true
            playback.removeCallbacks(firstFrameTimeout)
            if (!visible) updatePlayback()
        }

        private fun retryOnWallpaperSurface(message: String, error: Exception? = null) {
            Log.w("VideoWallpaper", message, error)
            releasePlayer()
            if (directPlayback || outputSurface?.isValid != true) return
            directPlayback = true
            updatePlayback()
        }

        private fun releasePlayer() {
            playback.removeCallbacks(firstFrameTimeout)
            player?.release()
            player = null
            prepared = false
            firstFrame = false
            renderer?.close()
            renderer = null
        }
    }

    private companion object {
        const val FIRST_FRAME_TIMEOUT_MS = 2500L
    }
}
