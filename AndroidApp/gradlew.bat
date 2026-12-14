@echo off
setlocal
set APP_HOME=%~dp0
if not defined JAVA_HOME (
    echo JAVA_HOME is not set. Install a supported JDK and configure JAVA_HOME.
    exit /b 1
)
if not exist "%APP_HOME%gradle\wrapper\gradle-wrapper.jar" (
    echo Missing gradle\wrapper\gradle-wrapper.jar.
    exit /b 1
)
"%JAVA_HOME%\bin\java.exe" -classpath "%APP_HOME%gradle\wrapper\gradle-wrapper.jar" org.gradle.wrapper.GradleWrapperMain %*
