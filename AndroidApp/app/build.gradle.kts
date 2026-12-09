plugins {
    id("com.android.application")
}

val configuredApiBaseUrl = providers.gradleProperty("apiBaseUrl").orElse("").get()
val debugApiBaseUrl = configuredApiBaseUrl.ifBlank { "http://10.0.2.2:8080/" }

android {
    namespace = "com.cebu.emergency.mobile"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.cebu.emergency.mobile"
        minSdk = 23
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        debug {
            buildConfigField("String", "API_BASE_URL", "\"$debugApiBaseUrl\"")
        }
        release {
            buildConfigField("String", "API_BASE_URL", "\"$configuredApiBaseUrl\"")
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    val roomVersion = "2.6.1"
    implementation("androidx.room:room-runtime:$roomVersion")
    annotationProcessor("androidx.room:room-compiler:$roomVersion")
    implementation("androidx.work:work-runtime:2.9.1")
}
