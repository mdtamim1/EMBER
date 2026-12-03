# Preserve Capacitor WebView JS interfaces, plugin annotations, and EMBER MainActivity
-keepattributes SourceFile,LineNumberTable,*Annotation*

-keep class com.ember.attendance.** { *; }
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.plugins.** { *; }

-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

-keep @com.getcapacitor.annotation.CapacitorPlugin class * {
    @com.getcapacitor.PluginMethod <methods>;
}

-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
}

-dontwarn org.apache.cordova.**
