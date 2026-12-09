plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}
android {
    namespace = "com.studioveldkaap.openera"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.studioveldkaap.openera"
        minSdk = 26
        targetSdk = 36
        versionCode = 3
        versionName = "0.3.0"
        ndk { abiFilters += "arm64-v8a" }
        // The host the phone talks to. USB (`adb reverse`) is the default and
        // needs no wifi or internet. Override for a tunnel or a deployed host:
        //   ./gradlew assembleDebug -PopenEraServer=https://example.trycloudflare.com
        val server = (project.findProperty("openEraServer") as String?)?.trim()
            ?.takeIf { it.isNotEmpty() } ?: "http://127.0.0.1:4318"
        buildConfigField("String", "SERVER_ENDPOINT", "\"$server\"")
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
dependencies {
    implementation("app.rive:rive-android:11.17.0")
    implementation(platform("androidx.compose:compose-bom:2025.11.01"))
    implementation("androidx.activity:activity-compose:1.12.0")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
}
