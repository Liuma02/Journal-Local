# Windows and Android builds (Tauri 2)

The Windows and Android apps are the same React app inside a native shell. They use the
same Supabase project, the same sign-in and the same data as the web app, so nothing is
stored separately per platform.

> **Status (2026-11-26):** the configuration is written but **no installer, APK or AAB has
> been built yet**. The development machine had no Rust toolchain or Android SDK and only
> ~0.8 GB of free disk space. Follow the steps below on a machine with the prerequisites.
> Nothing here has been tested on a device.

## What the native shell adds

| Feature | How |
|---|---|
| Save reports and backups | Native "Save as" dialog (`tauri-plugin-dialog`) and file write (`tauri-plugin-fs`). Falls back to a normal download if the plugin is missing. |
| Share reports (Android) | Android WebView has no Web Share API, so files are saved and can be shared from the Files app. |
| Camera for screenshots | "Take photo" button on touch screens (`<input capture>`). The system asks for camera access only when it's used. |
| Gallery / file picker | Standard file inputs, which open the system picker on Windows and Android. |
| Offline / sync status | Cloud icon in the top bar shows synced, syncing, offline or a sync problem. Reads are retried automatically and writes are not (see below). |
| Sign-in | Email and password through Supabase, with the session kept in the app's storage. |

**Permissions:** the capability file (`src-tauri/capabilities/default.json`) grants only
`core:default`, `dialog:allow-save` and `fs:allow-write-file` (writes are limited to the path the
user picked in the dialog). No Android permissions are declared beyond Internet access.

**Offline:** the apps show data that is already on screen and warn when offline, but
**they do not edit offline and sync later.** Changes need a connection. Duplicate trades
are prevented by the `client_ref` key when a save is retried.

**Auth emails:** password-reset and confirmation links open the web address in
`VITE_PUBLIC_SITE_URL`. Native deep links for these emails aren't set up.

## Windows

### Prerequisites (about 6–8 GB)

1. **Microsoft C++ Build Tools**: "Desktop development with C++" workload.
2. **WebView2**: already included in Windows 10 (since 1803) and Windows 11.
3. **Rust**: install with `rustup` and use the stable MSVC toolchain.

```powershell
winget install --id Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

```powershell
winget install --id Rustlang.Rustup
```

```powershell
rustup default stable-msvc
```

### Run and build

```powershell
npm run tauri:dev
```

```powershell
npm run tauri:build
```

Installers are written to `src-tauri/target/release/bundle/nsis/` (`.exe`, installs per user)
and `.../bundle/msi/`. For distribution, sign them with a code-signing certificate.

### Test checklist

- Sign in. The same trades appear as on the web.
- Add a screenshot on Windows, then confirm it opens on the web.
- Export a PDF report and a backup. The Save dialog appears and the files open.
- Unplug the network: the cloud icon shows offline. Reconnect: it returns to synced.

## Android

### Prerequisites (about 10–15 GB)

1. **Android Studio**. In the SDK Manager, install:
   - Android SDK Platform 34
   - Platform-Tools
   - Build-Tools
   - Command-line Tools
   - NDK (Side by side)
2. **JDK 17**. Android Studio's bundled JBR works.
3. **Environment variables**, for example:

```powershell
[Environment]::SetEnvironmentVariable('JAVA_HOME', 'C:\Program Files\Android\Android Studio\jbr', 'User')
```

```powershell
[Environment]::SetEnvironmentVariable('ANDROID_HOME', "$env:LOCALAPPDATA\Android\Sdk", 'User')
```

```powershell
[Environment]::SetEnvironmentVariable('NDK_HOME', "$env:LOCALAPPDATA\Android\Sdk\ndk\<version>", 'User')
```

4. **Rust Android targets:**

```powershell
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
```

### Create the Android project (once)

```powershell
npm run tauri -- android init
```

This generates `src-tauri/gen/android`. App id `com.twentypoint.app`, name 20 Point,
minimum SDK 26 (Android 8). Icons come from `src-tauri/icons/android`.

### Debug APK on a phone

1. On the phone, enable Developer options and USB debugging, then connect it.
2. Run the app in development mode:

```powershell
npm run android:dev
```

To build a debug APK and install it:

```powershell
npm run tauri -- android build --debug --apk
```

```powershell
adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
```

### Release APK and AAB

1. Create a signing key once and keep it safe. Losing it means you can't update the app on Google Play.

```powershell
keytool -genkey -v -keystore $env:USERPROFILE\tradejournal-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

2. Create `src-tauri/gen/android/keystore.properties`. Never commit this file.

```
password=<keystore password>
keyAlias=upload
storeFile=C:\\Users\\<you>\\tradejournal-upload.jks
```

3. Add a release `signingConfig` that reads this file in `src-tauri/gen/android/app/build.gradle.kts`. The Tauri Android signing guide shows the snippet.

4. Build the release APK and the App Bundle:

```powershell
npm run android:build:apk
```

```powershell
npm run android:build:aab
```

Outputs:
- `.../outputs/apk/universal/release/app-universal-release.apk`
- `.../outputs/bundle/universalRelease/app-universal-release.aab`

### Google Play

1. Create the app in the Play Console and enrol in Play App Signing.
2. Upload the `.aab` to an internal testing track.
3. Complete the Data safety form. The app stores account email, trading records and images
   in your own Supabase project, and it doesn't share data with third parties.
4. Add a privacy policy URL, a content rating and screenshots for phone and tablet.

### Test checklist

- Sign in on the phone. The trades created on the web are there.
- Create a trade on the phone, then check it on the web and Windows.
- Use "Take photo" on a trade. The camera opens; denying permission shows no crash.
- Import a `.pptx` from phone storage, then review and save a slide.
- Generate a report and save it; open it from the Files app.
- Switch to airplane mode: the offline banner and cloud icon appear.
