# Emergency Responder Locator for Android

This is a new native Android client. The existing Spring Boot backend remains in `../Backend`; the web client remains at the repository root.

## Open and run

1. Install Android Studio and its Android SDK.
2. Use JDK 21 for Gradle. Gradle 8.13 does not support JDK 25. In PowerShell, set `JAVA_HOME` to your JDK 21 installation before invoking the wrapper:

   ```powershell
   $env:JAVA_HOME = "C:\path\to\jdk-21"
   $env:Path = "$env:JAVA_HOME\bin;$env:Path"
   ```

   If Android Studio shows a **Gradle JDK** selector for this project, select the same JDK 21 installation there.
3. Open the `AndroidApp` folder in Android Studio and allow Gradle sync to finish.
4. Start the Spring Boot backend.
5. Run the `app` configuration on an emulator or a physical Android phone.

The default debug build targets `http://10.0.2.2:8080/`, which routes from the standard Android emulator to the host computer's port 8080. To use a physical phone instead of an emulator, enable Developer options and USB debugging on the phone, connect it to the computer, approve the USB debugging prompt, then choose the phone as the run target in Android Studio. This does not require Windows Hypervisor Platform.

For a USB-connected phone, build against the phone's loopback address and forward the backend port over ADB:

```powershell
$env:JAVA_HOME = "C:\path\to\jdk-21"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
.\gradlew.bat assembleDebug -PapiBaseUrl=http://127.0.0.1:8080/
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb reverse tcp:8080 tcp:8080
```

Alternatively, if not using USB forwarding, set `apiBaseUrl` to the computer's reachable LAN address (for example `http://192.168.1.20:8080/`); the phone and computer must be on the same network and the backend must allow inbound connections on port 8080. Do not use an HTTP URL for a production release; configure an HTTPS API URL with `-PapiBaseUrl`.

## Current implementation

- Native Java/XML responder registration and OTP verification, using the existing backend endpoints.
- Responder password sign-in uses the existing password challenge and OTP verification endpoints. The access token is stored in app-private preferences; the current responder profile is cached locally.
- Password recovery uses the backend's existing request, OTP verification, and reset-completion endpoints.
- Emergency reports are saved to a Room database before submission. WorkManager queues synchronization until a network is available; a stable client UUID and server lookup help avoid reposting a report if the app stops after server acceptance.
- The local report history shows queued, synced, and server-rejected reports. Reports rejected by the server stay on-device for review.
- Reporters can explicitly grant location permission and attach a one-time location fix to an emergency report; reports can still be saved without location permission or a location fix.
- Registration form details can be saved locally after a network failure. Passwords are never stored; re-enter the password and submit the registration when online. OTP verification still requires the backend.
- The Units tab refreshes the backend's public, approved, on-duty responder directory and caches the result for offline viewing. It does not expose responder phone numbers, and an empty or stale cache is not proof that help is available.
- The Emergency tab can open the phone dialer with 911 prefilled. The app does not place the call automatically; cellular service and local emergency-number availability are required.
- A development code is displayed only when the backend returns `developmentCode`; production continues to rely on the configured SMS provider.
- Debug builds permit cleartext traffic to support the standard emulator URL. Configure HTTPS for release builds; release builds do not enable cleartext traffic.

The app uses the existing Spring Boot API and does not add authentication, OTP, or incident endpoints. Saving an incident records it in the app/backend only; it does not dispatch responders or contact emergency services.
