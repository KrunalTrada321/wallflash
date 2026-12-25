package com.wallflash

import android.app.WallpaperManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import java.io.File
import java.io.IOException
import java.util.UUID

internal class LiveWallpaperFiles(context: Context, private val kind: LiveWallpaperKind) {
    private val manager = WallpaperManager.getInstance(context)
    private val service = ComponentName(context, kind.service)
    val preferences = context.getSharedPreferences("${kind.fileTag}_wallpaper", Context.MODE_PRIVATE)
    private val active = File(context.filesDir, "wallpaper-${kind.fileTag}")
    private val preview = File(context.filesDir, "wallpaper-${kind.fileTag}-preview")
    val activeKey = "active_${kind.fileTag}"
    private val previewKey = "preview_${kind.fileTag}"

    fun stagePreview(file: File) = synchronized(fileLock) {
        val homeId = wallpaperId(WallpaperManager.FLAG_SYSTEM)
        val lockId = wallpaperId(WallpaperManager.FLAG_LOCK)
        if (!file.renameTo(preview)) throw IOException("Could not prepare the live wallpaper.")
        preferences.edit()
            .putString(previewKey, UUID.randomUUID().toString())
            .putInt(PREVIEW_HOME_ID, homeId)
            .putInt(PREVIEW_LOCK_ID, lockId)
            .apply()
    }

    fun finishPreview(confirmed: Boolean): Boolean = synchronized(fileLock) {
        val pending = preferences.getString(previewKey, null) ?: return false
        val applied = preferences.getString(activeKey, null) == pending ||
            confirmed || systemSelectedPreview()
        if (applied) promotePreview(pending)
        discardPreviewLocked()
        applied
    }

    fun discardPreview() = synchronized(fileLock) {
        discardPreviewLocked()
    }

    fun fileForRendering(isPreview: Boolean): File = synchronized(fileLock) {
        if (preview.isFile) {
            if (isPreview) return preview
            val pending = preferences.getString(previewKey, null)
            if (pending != null && systemSelectedPreview()) promotePreview(pending)
        }
        active
    }

    private fun promotePreview(pending: String) {
        if (preferences.getString(activeKey, null) == pending && active.isFile) return
        if (!preview.renameTo(active)) throw IOException("Could not save the selected live wallpaper.")
        preferences.edit().putString(activeKey, pending).apply()
    }

    private fun discardPreviewLocked() {
        preview.delete()
        preferences.edit().remove(previewKey).remove(PREVIEW_HOME_ID).remove(PREVIEW_LOCK_ID).apply()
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
        private const val PREVIEW_HOME_ID = "preview_home_id"
        private const val PREVIEW_LOCK_ID = "preview_lock_id"
        private const val UNKNOWN_ID = Int.MIN_VALUE
        private val fileLock = Any()
    }
}

internal enum class LiveWallpaperKind(val fileTag: String, val service: Class<*>) {
    VIDEO("video", VideoWallpaperService::class.java),
    PARALLAX("parallax", ParallaxWallpaperService::class.java),
}
