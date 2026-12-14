package com.wallflash

import android.app.WallpaperManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import java.io.File
import java.io.IOException
import java.util.UUID

internal class VideoWallpaperFiles(context: Context) {
    private val manager = WallpaperManager.getInstance(context)
    private val service = ComponentName(context, VideoWallpaperService::class.java)
    val preferences = context.getSharedPreferences("video_wallpaper", Context.MODE_PRIVATE)
    private val active = File(context.filesDir, "wallpaper-video")
    private val preview = File(context.filesDir, "wallpaper-video-preview")

    fun stagePreview(video: File) = synchronized(fileLock) {
        val homeId = wallpaperId(WallpaperManager.FLAG_SYSTEM)
        val lockId = wallpaperId(WallpaperManager.FLAG_LOCK)
        if (!video.renameTo(preview)) throw IOException("Could not prepare the wallpaper video.")
        preferences.edit()
            .putString(PREVIEW_VIDEO, UUID.randomUUID().toString())
            .putInt(PREVIEW_HOME_ID, homeId)
            .putInt(PREVIEW_LOCK_ID, lockId)
            .apply()
    }

    fun finishPreview(confirmed: Boolean): Boolean = synchronized(fileLock) {
        val pending = preferences.getString(PREVIEW_VIDEO, null) ?: return false
        val applied = preferences.getString(ACTIVE_VIDEO, null) == pending ||
            confirmed || systemSelectedPreview()
        if (applied) promotePreview(pending)
        discardPreviewLocked()
        applied
    }

    fun discardPreview() = synchronized(fileLock) {
        discardPreviewLocked()
    }

    fun videoForPlayback(isPreview: Boolean): File = synchronized(fileLock) {
        if (preview.isFile) {
            if (isPreview) return preview
            val pending = preferences.getString(PREVIEW_VIDEO, null)
            if (pending != null && systemSelectedPreview()) promotePreview(pending)
        }
        active
    }

    private fun promotePreview(pending: String) {
        if (preferences.getString(ACTIVE_VIDEO, null) == pending && active.isFile) return
        if (!preview.renameTo(active)) throw IOException("Could not save the selected wallpaper video.")
        preferences.edit().putString(ACTIVE_VIDEO, pending).apply()
    }

    private fun discardPreviewLocked() {
        preview.delete()
        preferences.edit().remove(PREVIEW_VIDEO).remove(PREVIEW_HOME_ID).remove(PREVIEW_LOCK_ID).apply()
    }

    private fun systemSelectedPreview(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return false
        return wasSelectedFor(WallpaperManager.FLAG_SYSTEM, PREVIEW_HOME_ID) ||
            wasSelectedFor(WallpaperManager.FLAG_LOCK, PREVIEW_LOCK_ID)
    }

    @android.annotation.TargetApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
    private fun wasSelectedFor(which: Int, previousIdKey: String): Boolean = try {
        val previousId = preferences.getInt(previousIdKey, UNKNOWN_ID)
        previousId != UNKNOWN_ID &&
            manager.getWallpaperId(which) != previousId &&
            manager.getWallpaperInfo(which)?.component == service
    } catch (_: SecurityException) {
        false
    }

    private fun wallpaperId(which: Int): Int = try {
        manager.getWallpaperId(which)
    } catch (_: SecurityException) {
        UNKNOWN_ID
    }

    companion object {
        const val ACTIVE_VIDEO = "active_video"
        private const val PREVIEW_VIDEO = "preview_video"
        private const val PREVIEW_HOME_ID = "preview_home_id"
        private const val PREVIEW_LOCK_ID = "preview_lock_id"
        private const val UNKNOWN_ID = Int.MIN_VALUE
        private val fileLock = Any()
    }
}
