# Emergency Responder Locator for Android

This is a new native Android client. The existing Spring Boot backend remains in `../Backend`; the web client remains at the repository root.

## Open and run

1. Install Android Studio and its Android SDK.
2. Set Android Studio's Gradle JDK to its bundled JDK 17 or 21. Gradle 8.13 does not support this workspace's JDK 25.
3. Open the `AndroidApp` folder in Android Studio and allow Gradle sync to finish.
4. Start the Spring Boot backend.
5. Run the `app` configuration on an Android emulator.

The debug build targets `http://10.0.2.2:8080/`, which routes from the standard Android emulator to the host computer's port 8080. For a physical device, set a reachable backend URL when building, for example:

```text
gradlew.bat assembleDebug -PapiBaseUrl=http://192.168.1.20:8080/
```

Replace the example address with the computer's LAN address. The phone and computer must be on the same network, and the backend must allow inbound connections on port 8080. Do not use an HTTP URL for a production release; configure an HTTPS API URL with `-PapiBaseUrl`.

## Current implementation

- Native Java/XML responder registration and OTP verification, using the existing backend endpoints.
- Responder password sign-in uses the existing password challenge and OTP verification endpoints. The access token is stored in app-private preferences; the current responder profile is cached locally.
- Password recovery uses the backend's existing request, OTP verification, and reset-completion endpoints.
- Emergency reports are saved to a Room database before submission. WorkManager queues synchronization until a network is available; a stable client UUID and server lookup help avoid reposting a report if the app stops after server acceptance.
- The local report history shows queued, synced, and server-rejected reports. Reports rejected by the server stay on-device for review.
- A development code is displayed only when the backend returns `developmentCode`; production continues to rely on the configured SMS provider.
- Debug builds permit cleartext traffic to support the standard emulator URL. Configure HTTPS for release builds; release builds do not enable cleartext traffic.

The app uses the existing Spring Boot API and does not add authentication, OTP, or incident endpoints. Emergency reports currently omit GPS coordinates because the native form does not request location permission or collect a location.
