package com.wallflash

import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.GLES11Ext.GL_TEXTURE_EXTERNAL_OES
import android.opengl.GLES20
import android.os.Handler
import android.view.Surface
import java.nio.ByteBuffer
import java.nio.ByteOrder

// The decoder supplies a texture, so the wallpaper can keep the video's aspect ratio on any surface.
internal class WallpaperVideoRenderer(
    private val output: Surface,
    handler: Handler,
    private val onFirstFrame: () -> Unit,
    private val onError: (Exception) -> Unit,
) : AutoCloseable {
    private var eglDisplay = EGL14.EGL_NO_DISPLAY
    private var eglContext = EGL14.EGL_NO_CONTEXT
    private var eglSurface = EGL14.EGL_NO_SURFACE
    private var texture: SurfaceTexture? = null
    private var decoderSurface: Surface? = null
    private val textureMatrix = FloatArray(16)
    private var textureMatrixLocation = -1
    private var cropScaleLocation = -1
    private var surfaceWidth = 0
    private var surfaceHeight = 0
    private var videoWidth = 0
    private var videoHeight = 0
    private var hasFrame = false
    private var displayedFrame = false
    private val vertices = ByteBuffer.allocateDirect(8 * Float.SIZE_BYTES)
        .order(ByteOrder.nativeOrder())
        .asFloatBuffer()
        .apply {
            put(floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f))
            position(0)
        }

    val inputSurface: Surface
        get() = checkNotNull(decoderSurface)

    init {
        try {
            openEglSurface()
            val program = linkProgram()
            GLES20.glUseProgram(program)
            textureMatrixLocation = GLES20.glGetUniformLocation(program, "uTextureMatrix")
            cropScaleLocation = GLES20.glGetUniformLocation(program, "uCropScale")
            val position = GLES20.glGetAttribLocation(program, "aPosition")
            GLES20.glEnableVertexAttribArray(position)
            GLES20.glVertexAttribPointer(position, 2, GLES20.GL_FLOAT, false, 0, vertices)
            GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
            GLES20.glUniform1i(GLES20.glGetUniformLocation(program, "uVideo"), 0)

            val textures = IntArray(1)
            GLES20.glGenTextures(1, textures, 0)
            GLES20.glBindTexture(GL_TEXTURE_EXTERNAL_OES, textures[0])
            GLES20.glTexParameteri(GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
            GLES20.glTexParameteri(GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
            GLES20.glTexParameteri(GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
            GLES20.glClearColor(0f, 0f, 0f, 1f)

            val videoTexture = SurfaceTexture(textures[0])
            texture = videoTexture
            decoderSurface = Surface(videoTexture)
            videoTexture.setOnFrameAvailableListener(::onFrameAvailable, handler)
        } catch (error: Exception) {
            close()
            throw error
        }
    }

    fun resize(width: Int, height: Int) {
        surfaceWidth = width
        surfaceHeight = height
        updateLayout()
    }

    fun setVideoSize(width: Int, height: Int) {
        if (width <= 0 || height <= 0) return
        videoWidth = width
        videoHeight = height
        updateLayout()
    }

    private fun updateLayout() {
        if (videoWidth <= 0 || videoHeight <= 0 || surfaceWidth <= 0 || surfaceHeight <= 0) return
        val surfaceAspect = surfaceWidth.toFloat() / surfaceHeight
        val videoAspect = videoWidth.toFloat() / videoHeight
        GLES20.glViewport(0, 0, surfaceWidth, surfaceHeight)
        GLES20.glUniform2f(
            cropScaleLocation,
            minOf(1f, surfaceAspect / videoAspect),
            minOf(1f, videoAspect / surfaceAspect),
        )
        if (hasFrame) draw()
    }

    private fun onFrameAvailable(source: SurfaceTexture) {
        if (texture !== source || !output.isValid) return
        try {
            source.updateTexImage()
            source.getTransformMatrix(textureMatrix)
            hasFrame = true
            draw()
        } catch (error: Exception) {
            onError(error)
        }
    }

    private fun draw() {
        if (!output.isValid || videoWidth <= 0 || videoHeight <= 0 || surfaceWidth <= 0 || surfaceHeight <= 0) return
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
        GLES20.glUniformMatrix4fv(textureMatrixLocation, 1, false, textureMatrix, 0)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        if (EGL14.eglSwapBuffers(eglDisplay, eglSurface)) {
            if (!displayedFrame) {
                displayedFrame = true
                onFirstFrame()
            }
        } else if (output.isValid) {
            onError(IllegalStateException("Could not display the wallpaper video frame."))
        }
    }

    private fun openEglSurface() {
        eglDisplay = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
        val version = IntArray(2)
        check(eglDisplay != EGL14.EGL_NO_DISPLAY && EGL14.eglInitialize(eglDisplay, version, 0, version, 1))
        val attributes = intArrayOf(
            EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT,
            EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
            EGL14.EGL_RED_SIZE, 8,
            EGL14.EGL_GREEN_SIZE, 8,
            EGL14.EGL_BLUE_SIZE, 8,
            EGL14.EGL_NONE,
        )
        val configs = arrayOfNulls<EGLConfig>(1)
        val configCount = IntArray(1)
        check(EGL14.eglChooseConfig(eglDisplay, attributes, 0, configs, 0, 1, configCount, 0) && configCount[0] > 0)
        val config = checkNotNull(configs[0])
        eglContext = EGL14.eglCreateContext(
            eglDisplay, config, EGL14.EGL_NO_CONTEXT,
            intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0,
        )
        check(eglContext != EGL14.EGL_NO_CONTEXT)
        eglSurface = EGL14.eglCreateWindowSurface(eglDisplay, config, output, intArrayOf(EGL14.EGL_NONE), 0)
        check(eglSurface != EGL14.EGL_NO_SURFACE)
        check(EGL14.eglMakeCurrent(eglDisplay, eglSurface, eglSurface, eglContext))
    }

    private fun linkProgram(): Int {
        val vertex = compileShader(GLES20.GL_VERTEX_SHADER, VERTEX_SHADER)
        val fragment = compileShader(GLES20.GL_FRAGMENT_SHADER, FRAGMENT_SHADER)
        val program = GLES20.glCreateProgram()
        GLES20.glAttachShader(program, vertex)
        GLES20.glAttachShader(program, fragment)
        GLES20.glLinkProgram(program)
        val status = IntArray(1)
        GLES20.glGetProgramiv(program, GLES20.GL_LINK_STATUS, status, 0)
        check(status[0] == GLES20.GL_TRUE) { GLES20.glGetProgramInfoLog(program) }
        GLES20.glDeleteShader(vertex)
        GLES20.glDeleteShader(fragment)
        return program
    }

    private fun compileShader(type: Int, source: String): Int {
        val shader = GLES20.glCreateShader(type)
        GLES20.glShaderSource(shader, source)
        GLES20.glCompileShader(shader)
        val status = IntArray(1)
        GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, status, 0)
        check(status[0] == GLES20.GL_TRUE) { GLES20.glGetShaderInfoLog(shader) }
        return shader
    }

    override fun close() {
        decoderSurface?.release()
        decoderSurface = null
        texture?.release()
        texture = null
        if (eglDisplay == EGL14.EGL_NO_DISPLAY) return

        EGL14.eglMakeCurrent(eglDisplay, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
        if (eglSurface != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(eglDisplay, eglSurface)
        if (eglContext != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(eglDisplay, eglContext)
        EGL14.eglTerminate(eglDisplay)
        EGL14.eglReleaseThread()
        eglDisplay = EGL14.EGL_NO_DISPLAY
    }

    private companion object {
        val VERTEX_SHADER = """
            attribute vec2 aPosition;
            uniform mat4 uTextureMatrix;
            uniform vec2 uCropScale;
            varying mediump vec2 vTextureCoord;
            void main() {
                gl_Position = vec4(aPosition, 0.0, 1.0);
                vec2 uv = aPosition * uCropScale * 0.5 + 0.5;
                vTextureCoord = (uTextureMatrix * vec4(uv, 0.0, 1.0)).xy;
            }
        """.trimIndent()

        val FRAGMENT_SHADER = """
            #extension GL_OES_EGL_image_external : require
            precision mediump float;
            uniform samplerExternalOES uVideo;
            varying mediump vec2 vTextureCoord;
            void main() {
                gl_FragColor = texture2D(uVideo, vTextureCoord);
            }
        """.trimIndent()
    }
}
