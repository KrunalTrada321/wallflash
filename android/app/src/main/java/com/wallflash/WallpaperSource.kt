package com.wallflash

import android.content.ContentResolver
import android.net.Uri
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

internal fun copyWallpaperSource(resolver: ContentResolver, source: String, destination: File) {
    val uri = Uri.parse(source)
    when (uri.scheme) {
        "http", "https" -> {
            val connection = URL(source).openConnection() as HttpURLConnection
            try {
                connection.connectTimeout = 15_000
                connection.readTimeout = 30_000
                if (connection.responseCode !in 200..299) {
                    throw IOException("Could not download the selected media.")
                }
                connection.inputStream.use { input ->
                    destination.outputStream().use { output -> input.copyTo(output) }
                }
            } finally {
                connection.disconnect()
            }
        }
        "content", "file", "android.resource", null -> {
            val fileUri = if (uri.scheme == null) Uri.fromFile(File(source)) else uri
            val input = resolver.openInputStream(fileUri)
                ?: throw IOException("Could not open the selected file.")
            input.use { destination.outputStream().use { output -> it.copyTo(output) } }
        }
        else -> throw IOException("This media location is unsupported.")
    }
}
