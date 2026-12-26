package com.wallflash

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Handler
import android.os.Looper
import android.util.Log
import java.io.File
import java.util.concurrent.Executors

internal class ParallaxImage(private val bitmap: Bitmap) {
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val mesh = ParallaxMesh(samplePixels())

    fun draw(canvas: Canvas, width: Int, height: Int, tiltX: Float, tiltY: Float) {
        if (width <= 0 || height <= 0) return
        canvas.drawColor(Color.BLACK)
        mesh.project(bitmap.width, bitmap.height, width, height, tiltX, tiltY)
        canvas.drawBitmapMesh(
            bitmap, ParallaxMesh.CELLS, ParallaxMesh.CELLS, mesh.vertices, 0, null, 0, paint,
        )
    }

    private fun samplePixels(): IntArray {
        val size = ParallaxMesh.POINTS
        val preview = Bitmap.createScaledBitmap(bitmap, size, size, true)
        val pixels = IntArray(size * size)
        preview.getPixels(pixels, 0, size, 0, 0, size, size)
        if (preview !== bitmap) preview.recycle()
        return pixels
    }

    companion object {
        private val decoder = Executors.newSingleThreadExecutor()
        private val main = Handler(Looper.getMainLooper())

        fun load(file: File, onLoaded: (ParallaxImage?) -> Unit) = decoder.submit {
            val image = try {
                BitmapFactory.decodeFile(file.path)?.let(::ParallaxImage)
            } catch (error: RuntimeException) {
                Log.w("ParallaxWallpaper", "Could not decode wallpaper image", error)
                null
            }
            main.post { onLoaded(image) }
        }
    }
}
