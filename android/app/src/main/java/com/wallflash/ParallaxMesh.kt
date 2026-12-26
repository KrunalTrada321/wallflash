package com.wallflash

import kotlin.math.abs

internal class ParallaxMesh(private val pixels: IntArray) {
    val vertices = FloatArray(pixels.size * 2)
    private val curve = FloatArray(pixels.size)
    private val relief = estimateRelief()

    fun project(imageWidth: Int, imageHeight: Int, width: Int, height: Int, tiltX: Float, tiltY: Float) {
        val shortSide = minOf(width, height).toFloat()
        val drift = shortSide * 0.025f
        val padding = drift + 2f
        val scale = maxOf((width + 2 * padding) / imageWidth, (height + 2 * padding) / imageHeight)
        val halfWidth = imageWidth * scale / 2f
        val halfHeight = imageHeight * scale / 2f
        // A sideways camera move shifts nearer points further. The perspective divide
        // also foreshortens the side turning away from the viewer.
        val travel = shortSide * 0.17f
        for (row in 0..CELLS) {
            val v = 2f * row / CELLS - 1f
            for (column in 0..CELLS) {
                val u = 2f * column / CELLS - 1f
                val index = row * POINTS + column
                val perspective = 1f / (1f + 0.075f * curve[index] * (u * tiltX + v * tiltY))
                val shift = travel * relief[index]
                vertices[index * 2] = width / 2f + drift * tiltX + (u * halfWidth + shift * tiltX) * perspective
                vertices[index * 2 + 1] = height / 2f + drift * tiltY + (v * halfHeight + shift * tiltY) * perspective
            }
        }
    }

    private fun estimateRelief(): FloatArray {
        // Compare against the colors along each edge independently. A sky and a
        // ground can both belong to the background despite having different colors.
        val separation = FloatArray(pixels.size) { index ->
            val x = index % POINTS
            val y = index / POINTS
            val pixel = pixels[index]
            minOf(
                distance(pixel, pixels[x]),
                distance(pixel, pixels[CELLS * POINTS + x]),
                distance(pixel, pixels[y * POINTS]),
                distance(pixel, pixels[y * POINTS + CELLS]),
            )
        }
        val depth = FloatArray(pixels.size) { index ->
            val x = index % POINTS
            val y = index / POINTS
            val u = 2f * x / CELLS - 1f
            val v = 2f * y / CELLS - 1f
            val curvature = (1f - u * u) * (1f - v * v)
            curve[index] = curvature
            val left = maxOf(0, x - 2)
            val right = minOf(CELLS, x + 2)
            val top = maxOf(0, y - 2)
            val bottom = minOf(CELLS, y + 2)
            var sum = 0f
            for (row in top..bottom) {
                for (column in left..right) sum += separation[row * POINTS + column]
            }
            val average = sum / ((right - left + 1) * (bottom - top + 1))
            val subject = ((average - 0.035f) / 0.24f).coerceIn(0f, 1f)
            curvature * (0.30f + 0.70f * subject)
        }
        // Limit the depth step between neighboring points to keep triangles from
        // turning over when a high-contrast edge moves at full diagonal tilt.
        for (index in depth.indices) {
            if (index % POINTS > 0) depth[index] = minOf(depth[index], depth[index - 1] + MAX_DEPTH_STEP)
            if (index >= POINTS) depth[index] = minOf(depth[index], depth[index - POINTS] + MAX_DEPTH_STEP)
        }
        for (index in depth.indices.reversed()) {
            if (index % POINTS < CELLS) depth[index] = minOf(depth[index], depth[index + 1] + MAX_DEPTH_STEP)
            if (index < depth.size - POINTS) depth[index] = minOf(depth[index], depth[index + POINTS] + MAX_DEPTH_STEP)
        }
        return depth
    }

    private fun distance(a: Int, b: Int): Float {
        val red = abs((a shr 16 and 255) - (b shr 16 and 255))
        val green = abs((a shr 8 and 255) - (b shr 8 and 255))
        val blue = abs((a and 255) - (b and 255))
        return (red + green + blue) / 765f
    }

    companion object {
        const val CELLS = 32
        const val POINTS = CELLS + 1
        private const val MAX_DEPTH_STEP = 1.55f / CELLS
    }
}
