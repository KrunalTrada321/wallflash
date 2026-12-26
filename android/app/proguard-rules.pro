# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in proguard-android-optimize.txt.

# -----------------------------------------------------------------------------
# React Native Core & JNI
# -----------------------------------------------------------------------------
-keep,allowobfuscation @interface com.facebook.proguard.annotations.DoNotStrip
-keep,allowobfuscation @interface com.facebook.proguard.annotations.KeepGettersAndSetters
-keep,allowobfuscation @interface com.facebook.common.internal.DoNotStrip

-keep @com.facebook.proguard.annotations.DoNotStrip class * { *; }
-keep @com.facebook.common.internal.DoNotStrip class * { *; }

-keepclassmembers class * {
    @com.facebook.proguard.annotations.DoNotStrip *;
    @com.facebook.common.internal.DoNotStrip *;
}

-keepclassmembers class * {
    @com.facebook.react.uimanager.annotations.ReactProp <methods>;
    @com.facebook.react.uimanager.annotations.ReactPropGroup <methods>;
    @com.facebook.react.bridge.ReactMethod <methods>;
}

-keep class com.facebook.react.bridge.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }
-keep class com.facebook.react.views.text.** { *; }
-keep class com.facebook.jni.** { *; }

# Hermes
-keep class com.facebook.hermes.unicode.** { *; }

# -----------------------------------------------------------------------------
# React Native Reanimated, Screens, Gesture Handler
# -----------------------------------------------------------------------------
-keep class com.swmansion.reanimated.** { *; }
-keepclassmembers class com.swmansion.reanimated.** { *; }
-keep class com.swmansion.rnscreens.** { *; }
-keep class com.swmansion.gesturehandler.** { *; }

# -----------------------------------------------------------------------------
# Google Mobile Ads & Firebase
# -----------------------------------------------------------------------------
-keep public class com.google.android.gms.ads.** { public *; }
-keep public class com.google.ads.** { public *; }
-keepattributes *Annotation*
-dontwarn com.google.android.gms.**

# -----------------------------------------------------------------------------
# In-App Purchases (react-native-iap & Play Billing)
# -----------------------------------------------------------------------------
-keep class com.dooboolab.rniap.** { *; }
-keep class com.android.billingclient.api.** { *; }

# -----------------------------------------------------------------------------
# Media & Images (Fresco & React Native Video)
# -----------------------------------------------------------------------------
-keep class com.brentvatne.react.** { *; }
-keep class com.facebook.imagepipeline.** { *; }
-keep class com.facebook.drawee.** { *; }
-keepclassmembers class * {
    native <methods>;
}

# -----------------------------------------------------------------------------
# Skia
# -----------------------------------------------------------------------------
-keep class com.shopify.reactnative.skia.** { *; }

# -----------------------------------------------------------------------------
# OkHttp, Okio & Coroutines
# -----------------------------------------------------------------------------
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**
-keepnames class okhttp3.internal.publicsuffix.PublicSuffixDatabase

# -----------------------------------------------------------------------------
# Unity Ads & Mediation Adapter
# -----------------------------------------------------------------------------
-keepattributes SourceFile,LineNumberTable
-keepattributes JavascriptInterface
-keep class android.webkit.JavascriptInterface { *; }

-keep class com.unity3d.ads.** { *; }
-keep class com.unity3d.services.** { *; }

-dontwarn com.unity3d.ads.**
-dontwarn com.unity3d.services.**
-dontwarn com.google.ar.core.**

# -----------------------------------------------------------------------------
# Meta Audience Network & Mediation Adapter
# -----------------------------------------------------------------------------
-keep class com.facebook.ads.** { *; }
-dontwarn com.facebook.ads.**

# Google User Messaging Platform
-keep class com.google.android.gms.internal.consent_sdk.** { *; }
