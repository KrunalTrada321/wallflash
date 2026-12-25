package com.wallflash

import android.app.Activity
import android.app.AlertDialog
import android.app.WallpaperManager
import android.content.ComponentName
import android.content.Intent
import android.media.MediaCodecList
import android.media.MediaExtractor
import android.media.MediaFormat
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.ProgressBar
import java.io.File
import java.io.IOException
import java.util.concurrent.Executors

class VideoWallpaperActivity : Activity() {
    private val kind by lazy {
        if (intent.getBooleanExtra(PARALLAX, false)) LiveWallpaperKind.PARALLAX else LiveWallpaperKind.VIDEO
    }
    private val files by lazy { LiveWallpaperFiles(this, kind) }
    private var preparingSource: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(FrameLayout(this).apply {
            addView(ProgressBar(context), FrameLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT, Gravity.CENTER))
        })

        // A restored activity can receive the picker result before React Native has started.
        if (savedInstanceState != null) {
            savedInstanceState.getString(SOURCE)?.let(::prepareMedia)
        } else {
            val source = intent.getStringExtra(SOURCE)
            if (source == null) {
                val picker = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "video/*"
                }
                try {
                    startActivityForResult(picker, PICK_VIDEO)
                } catch (error: Exception) {
                    showError("Could not open the Android file picker.")
                }
            } else {
                prepareMedia(source)
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString(SOURCE, preparingSource)
        super.onSaveInstanceState(outState)
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        when (requestCode) {
            PICK_VIDEO -> {
                val uri = data?.data
                if (resultCode == RESULT_OK && uri != null) {
                    prepareMedia(uri.toString())
                } else {
                    finish()
                }
            }
            PREVIEW_WALLPAPER -> {
                try {
                    val applied = files.finishPreview(resultCode == RESULT_OK)
                    setResult(if (applied) RESULT_OK else RESULT_CANCELED)
                    finish()
                } catch (error: IOException) {
                    showError(error.message ?: "Could not save the selected live wallpaper.")
                }
            }
        }
    }

    private fun prepareMedia(source: String) {
        preparingSource = source
        val app = applicationContext
        worker.execute {
            var temporaryFile: File? = null
            try {
                val file = File.createTempFile("wallpaper-${kind.fileTag}-", null, app.filesDir)
                temporaryFile = file
                copyWallpaperSource(app.contentResolver, source, file)
                if (kind == LiveWallpaperKind.VIDEO) checkVideo(file)
                runOnUiThread { showPreview(file) }
            } catch (error: Exception) {
                temporaryFile?.delete()
                runOnUiThread { showError(error.message ?: "Could not prepare the live wallpaper.") }
            }
        }
    }

    private fun showPreview(file: File) {
        try {
            if (isFinishing || isDestroyed) return
            files.stagePreview(file)
            preparingSource = null
            val preview = Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER).apply {
                putExtra(
                    WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT,
                    ComponentName(this@VideoWallpaperActivity, kind.service),
                )
            }
            startActivityForResult(preview, PREVIEW_WALLPAPER)
        } catch (error: Exception) {
            files.discardPreview()
            showError("Could not open the Android live wallpaper preview.")
        } finally {
            file.delete()
        }
    }

    private fun showError(message: String) {
        if (isFinishing || isDestroyed) return
        preparingSource = null
        AlertDialog.Builder(this)
            .setTitle("Couldn’t set live wallpaper")
            .setMessage(message)
            .setPositiveButton(android.R.string.ok) { _, _ -> finish() }
            .setOnCancelListener { finish() }
            .show()
    }

    private fun checkVideo(file: File) {
        val extractor = MediaExtractor()
        try {
            extractor.setDataSource(file.path)
            val decoders = MediaCodecList(MediaCodecList.REGULAR_CODECS)
            val hasPlayableVideo = (0 until extractor.trackCount).any { index ->
                val format = extractor.getTrackFormat(index)
                format.getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true &&
                    decoders.findDecoderForFormat(format) != null
            }
            check(hasPlayableVideo)
        } catch (error: Exception) {
            throw IOException("Choose a video file supported by this device.", error)
        } finally {
            extractor.release()
        }
    }

    companion object {
        const val SOURCE = "wallflash.wallpaper.source"
        const val PARALLAX = "wallflash.wallpaper.parallax"
        private const val PICK_VIDEO = 1
        private const val PREVIEW_WALLPAPER = 2
        private val worker = Executors.newSingleThreadExecutor()
    }
}
