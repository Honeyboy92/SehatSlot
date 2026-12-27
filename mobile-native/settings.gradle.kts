pluginManagement {
    // The existing GitHub debug workflow still runs Gradle 8.7.
    plugins {
        id("com.android.application") version (if (org.gradle.util.GradleVersion.current() >= org.gradle.util.GradleVersion.version("8.13")) "8.13.0" else "8.5.0")
    }
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "SehatSlot"
include(":app")
