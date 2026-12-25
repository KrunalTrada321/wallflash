package com.wallflash

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Point
import android.graphics.RectF
import android.hardware.display.DisplayManager
import android.media.ExifInterface
import android.os.Build
import android.view.Display
import java.io.File
import java.io.IOException

internal fun createPortraitWallpaper(context: Context, file: File): Bitmap {
    val display = context.getSystemService(DisplayManager::class.java)?.getDisplay(Display.DEFAULT_DISPLAY)
    val metrics = context.resources.displayMetrics
    val screen = Point(metrics.widthPixels, metrics.heightPixels)
    @Suppress("DEPRECATION")
    display?.getRealSize(screen)
    val width = minOf(screen.x, screen.y)
    val height = maxOf(screen.x, screen.y)

    val image = decodeWallpaper(file)
    try {
        val scale = maxOf(width.toFloat() / image.width, height.toFloat() / image.height)
        val scaledWidth = image.width * scale
        val scaledHeight = image.height * scale
        val left = (width - scaledWidth) / 2
        val top = (height - scaledHeight) / 2
        val target = RectF(left, top, left + scaledWidth, top + scaledHeight)
        return Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).apply {
            val canvas = Canvas(this)
            canvas.drawColor(Color.BLACK)
            canvas.drawBitmap(image, null, target, Paint(Paint.FILTER_BITMAP_FLAG))
        }
    } finally {
        image.recycle()
    }
}

internal fun decodeWallpaper(
    file: File,
    pixelLimit: Long = 16_000_000L,
    maxDimension: Int = Int.MAX_VALUE,
): Bitmap {
    fun sampleSize(width: Int, height: Int) = wallpaperSampleSize(width, height, pixelLimit, maxDimension)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        return ImageDecoder.decodeBitmap(ImageDecoder.createSource(file)) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            decoder.setTargetSampleSize(sampleSize(info.size.width, info.size.height))
        }
    }

    val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.path, options)
    options.inJustDecodeBounds = false
    options.inSampleSize = sampleSize(options.outWidth, options.outHeight)
    val bitmap = BitmapFactory.decodeFile(file.path, options)
        ?: throw IOException("The selected image could not be read.")

    val orientation = try {
        ExifInterface(file.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
    } catch (_: IOException) {
        ExifInterface.ORIENTATION_NORMAL
    }
    val transform = Matrix()
    when (orientation) {
        ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> transform.setScale(-1f, 1f)
        ExifInterface.ORIENTATION_ROTATE_180 -> transform.setRotate(180f)
        ExifInterface.ORIENTATION_FLIP_VERTICAL -> transform.setScale(1f, -1f)
        ExifInterface.ORIENTATION_TRANSPOSE -> {
            transform.setRotate(90f)
            transform.postScale(-1f, 1f)
        }
        ExifInterface.ORIENTATION_ROTATE_90 -> transform.setRotate(90f)
        ExifInterface.ORIENTATION_TRANSVERSE -> {
            transform.setRotate(-90f)
            transform.postScale(-1f, 1f)
        }
        ExifInterface.ORIENTATION_ROTATE_270 -> transform.setRotate(-90f)
    }
    if (transform.isIdentity) return bitmap
    return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, transform, true).also {
        if (it !== bitmap) bitmap.recycle()
    }
}

private fun wallpaperSampleSize(width: Int, height: Int, pixelLimit: Long, maxDimension: Int): Int {
    var sampleSize = 1
    while (maxOf(width, height) / sampleSize > maxDimension ||
        (width / sampleSize).toLong() * (height / sampleSize) > pixelLimit
    ) {
        sampleSize *= 2
    }
    return sampleSize
}

