package com.wallflash

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Handler
import android.os.Looper
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.abs

internal class ParallaxImage(private val bitmap: Bitmap) {
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val vertices = FloatArray(2 * POINTS * POINTS)
    private val depth = estimateDepth()

    fun draw(canvas: Canvas, width: Int, height: Int, tiltX: Float, tiltY: Float) {
        canvas.drawColor(Color.BLACK)
        val travel = minOf(width, height) * 0.045f
        // Overscan keeps every edge covered at the maximum displacement.
        val scale = maxOf((width + 2 * travel) / bitmap.width, (height + 2 * travel) / bitmap.height)
        val imageWidth = bitmap.width * scale
        val imageHeight = bitmap.height * scale
        val left = (width - imageWidth) / 2
        val top = (height - imageHeight) / 2
        for (y in 0..CELLS) {
            for (x in 0..CELLS) {
                val point = y * POINTS + x
                val movement = depth[point] * travel
                vertices[point * 2] = left + imageWidth * x / CELLS + movement * tiltX
                vertices[point * 2 + 1] = top + imageHeight * y / CELLS + movement * tiltY
            }
        }
        canvas.drawBitmapMesh(bitmap, CELLS, CELLS, vertices, 0, null, 0, paint)
    }

    private fun estimateDepth(): FloatArray {
        val preview = Bitmap.createScaledBitmap(bitmap, POINTS, POINTS, true)
        val pixels = IntArray(POINTS * POINTS)
        preview.getPixels(pixels, 0, POINTS, 0, 0, POINTS, POINTS)
        if (preview !== bitmap) preview.recycle()

        // Border colors approximate the background. Smooth the color differences so
        // neighboring mesh points move together, with a center bias for portraits.
        val border = pixels.filterIndexed { index, _ ->
            val x = index % POINTS
            val y = index / POINTS
            x == 0 || x == CELLS || y == 0 || y == CELLS
        }
        val red = border.sumOf(Color::red) / border.size
        val green = border.sumOf(Color::green) / border.size
        val blue = border.sumOf(Color::blue) / border.size
        val contrast = FloatArray(pixels.size) { index ->
            val pixel = pixels[index]
            (abs(Color.red(pixel) - red) + abs(Color.green(pixel) - green) + abs(Color.blue(pixel) - blue)) / 765f
        }
        return FloatArray(pixels.size) { index ->
            val x = index % POINTS
            val y = index / POINTS
            val startX = maxOf(0, x - 2)
            val endX = minOf(CELLS, x + 2)
            val startY = maxOf(0, y - 2)
            val endY = minOf(CELLS, y + 2)
            var sum = 0f
            for (row in startY..endY) {
                for (column in startX..endX) sum += contrast[row * POINTS + column]
            }
            val average = sum / ((endX - startX + 1) * (endY - startY + 1))
            val dx = 2f * x / CELLS - 1f
            val dy = 2f * y / CELLS - 1f
            val center = (1f - dx * dx) * (1f - dy * dy)
            0.2f + center * (0.45f + average * 0.35f)
        }
    }

    companion object {
        private const val CELLS = 20
        private const val POINTS = CELLS + 1
        private val decoder = Executors.newSingleThreadExecutor()
        private val main = Handler(Looper.getMainLooper())

        fun load(file: File, onLoaded: (ParallaxImage?) -> Unit) = decoder.submit {
            val image = BitmapFactory.decodeFile(file.path)?.let(::ParallaxImage)
            main.post { onLoaded(image) }
        }
    }
}
