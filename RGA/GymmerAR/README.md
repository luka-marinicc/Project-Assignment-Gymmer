# GymmerAR

Unity Android AR app for Gymmer: the user runs against a virtual partner and saves the
workout to the Gymmer backend.

- Unity 6000.6.11f1 with the Android Build Support module
- Universal Render Pipeline (URP)
- Vuforia Engine 11.4.4, pinned in `Packages/manifest.json`
- Android: API 29 (Android 10) minimum, IL2CPP, ARM64

## Installing Vuforia Engine

The Vuforia SDK archive is not stored in Git. Install it once before opening the project.

1. Sign in at https://developer.vuforia.com/downloads/sdk and download
   `add-vuforia-package-11-4-4.unitypackage` (Vuforia Engine 11.4.4 for Unity).
   Use exactly 11.4.4: the project expects this version.
2. Extract `com.ptc.vuforia.engine-11.4.4.tgz` from the `.unitypackage` into `Packages/`.
   From PowerShell in `RGA/GymmerAR`:

   ```powershell
   $pkg = "$HOME\Downloads\add-vuforia-package-11-4-4.unitypackage"
   $tmp = Join-Path $env:TEMP "vuforia-unitypackage"
   New-Item -ItemType Directory -Force $tmp | Out-Null
   tar -xzf $pkg -C $tmp
   $entry = Get-ChildItem $tmp -Directory |
       Where-Object { (Get-Content "$($_.FullName)\pathname" -TotalCount 1) -like "*com.ptc.vuforia.engine-11.4.4.tgz" }
   Copy-Item "$($entry.FullName)\asset" "Packages\com.ptc.vuforia.engine-11.4.4.tgz"
   Remove-Item -Recurse -Force $tmp
   ```

   Do not import the `.unitypackage` through Unity: the manifest already references
   the tarball, so its import script would leave the file in `Assets/Editor/Migration`.
3. Open `RGA/GymmerAR` in Unity Hub with 6000.6.11f1 and set the platform to Android
   (`File > Build Profiles > Android > Switch Platform`).
4. Accept the Vuforia Developer Agreement in `Help > Vuforia Engine > Show Developer Agreement`.
   Vuforia does not start at runtime until you accept it.
5. For AR runtime testing, configure your own Basic license key in `Window > Vuforia Configuration`.
   The key is saved in `Assets/Resources/VuforiaConfiguration.asset`, which Git ignores.
   Never commit license keys.

## Project structure

| Path in `Assets` | Responsibility |
|---|---|
| `Scenes` | `Login`, `Trainer`, `Partner`, in build order. `Trainer` and `Partner` use a Vuforia `ARCamera` |
| `Scripts/Auth` | Login, session, backend URL, and `ApiClient` for all requests. Shared by all scenes |
| `Scripts/GPS` | GPS, distance, time, pace, partner calculation (`VirtualPartner`) and `WorkoutSave` |
| `Scripts/AR` | Partner placement (`PartnerPlacement`, on a route with `RouteAlignment`), movement and animation (`PartnerWorkout`), and its UI (`PartnerHud`) |
| `Scripts/Route` | GPX route parsing (`GpxParser`), route distance, position and direction (`RouteGeometry`), user progress along the route (`RouteProgress`), and a route workout with a virtual partner (`RouteWorkout`). These need no Unity scene, GPS or AR. `RouteReceiver` receives a route from the mobile app and `SelectedRoute` keeps it |
| `Scripts/*/Editor` | Edit Mode tests |
| `UI` | UI Toolkit layouts and styles |
| `Settings/ApiConfig.asset` | Backend URLs |
| `Plugins/Android` | Android manifest with the deep link |

`Trainer` currently has only the AR camera. Its trainer features are not implemented here.

## Virtual trainer — teammate handover

See [the project plan](../Gymmer_AR_nacrt.pdf) for the full requirements.

Žan owns:
- The Trainer scene and exercise recognition using Vuforia Image Targets.
- The Blender character, rigging, textures and six animations:
  idle, squat, push-up, bicep curl, walking and running.
- Exercise playback, sets, repetitions and workout controls.

The existing authenticated fitness profile is available through
`AuthSession.Profile.activity_level`. Use it to determine the
recommended number of repetitions (8–15 according to the project plan).
The profile may be null when opening Trainer directly in the editor.

Reuse the existing authentication, API configuration and Vuforia setup.
Do not duplicate these components or rewrite the GPS and Partner systems.

For the running partner, follow the `MovementState` Animator contract
documented below when providing the shared animated character.

### Why these boundaries matter for AI agents

Without explicit ownership boundaries, coding agents such as
Claude Code and Codex may unnecessarily duplicate authentication,
restructure the Unity project or modify the completed Partner scene.

Respect the existing architecture and restrict changes to the
teammate's assigned responsibilities. Extend existing components
where necessary instead of replacing working implementations.

## Backend and login

Start the backend as described in `RAI/README.md`. Set the URLs in
`Assets/Settings/ApiConfig.asset`: one for the editor, one for Android.
Both default to `http://127.0.0.1:8000`.

On a USB-connected phone, forward that port to your computer:

```powershell
adb reverse tcp:8000 tcp:8000
```

Without USB, set the Android URL to your computer's LAN address and start the
backend with `--host 0.0.0.0`. Plain HTTP works only in the editor and in
development builds. Release builds need an HTTPS URL.

Use an existing Gymmer account with a fitness profile. `Login` calls `POST /auth/login`,
then `GET /users/me/profile`. The token stays in memory only, so the user logs in again
after the app closes. The backend token is valid for 24 hours.

## Workout calculations

| Value | Calculation |
|---|---|
| Distance | Sum of haversine distances between GPS fixes. Fixes with unknown accuracy or worse than 20 m are ignored |
| Time | Starts at the first accepted GPS fix, not at the button press. Uses a clock that phone time changes do not affect |
| Average pace | Minutes / kilometres. Empty while the distance is 0 |

GPS requests 5 m accuracy and an update every 2 m. Distances are not smoothed, so GPS
noise is counted too.

## Virtual partner

The user enters a pace (`5:30` or `5.5` min/km) and a distance in kilometres. From code:

```csharp
partnerWorkout.StartWorkout(5.5, 3000); // 5:30 min/km, 3000 metres
partnerWorkout.StopWorkout();
```

- Partner distance = elapsed minutes / target pace * 1000, limited to the target distance.
- Gap = partner distance - user distance. Within 5 m the user is on target.
- In AR the partner is the gap ahead of the user, but at least 2 m, also when the user leads.
  The text on screen shows the real gap.
- Movement is smoothed because GPS distance arrives in steps.
- The partner stands on a detected ground plane. After 10 seconds without ground tracking it
  follows the camera at an assumed height of 1.4 m.
- The partner stops at the target distance. The user ends the workout with **Finish workout**.

A green capsule stands in for the runner. To use another model, replace
`Partner/PlaceholderModel`: feet at the origin, facing +Z, in metres. The Animator is
optional. Its controller needs this parameter:

| Parameter | Type | Value | Meaning |
|---|---|---|---|
| `MovementState` | Int | 0 | Idle: no workout, waiting for GPS, stopped, or partner has finished |
| | | 1 | Walking: target speed below 2 m/s (slower than about 8:20 min/km) |
| | | 2 | Running: target speed of 2 m/s or more |

Use looping in-place clips and turn off `Apply Root Motion`: the code moves the partner.

## Route workout

When a route is selected, the Partner scene shows its length instead of the distance field. The user
enters a pace and starts the workout:

- The HUD shows the distance to the route beginning until a fresh GPS fix is within 20 m of it.
- The user then calibrates the direction, see below. Time, distance and the partner start with the
  calibration. The way to the start does not count.
- Progress is the place on the route. The distance is what the user travelled since the start,
  detours included. **Save workout** saves this distance and the elapsed time.
- `Partner gap` = partner distance - user progress on the route: `+` means that the user is behind.
- More than 25 m from the route, the HUD shows `Off route`. Time and the partner continue.
- The workout ends by itself in the last 20 m of the route, or the last 10 % of a route under 200 m.
  The user must also have travelled at least half of the route length, so a loop or a very short
  route does not end at its start.
- **Finish** ends it earlier. **Reset** clears the summary and keeps the route.

### Geographical placement

The partner stands at its calculated place on the route and faces its direction of travel. It is not
kept 2 m ahead of the user, so it can be far away or behind.

**Calibration**, once per workout, near the route beginning:

1. Point the phone at the ground until the HUD shows `AR: ground found`.
2. Stand still and point the phone along the first 10 m of the route. The HUD names the direction,
   for example north-east. The app does not use the compass.
3. Tap **Confirm direction**.

**Transformation** (`RouteAlignment`):

1. The last GPS fix is the reference. The haversine distance and bearing from it give metres east and
   north of the user (`RouteGeometry.ToLocal`).
2. Unity's +Z is north and +X is east, turned by `phone yaw - route start bearing` at the calibration.
3. The result is added to the position of the phone at the calibration, at the height of the ground.

The reference and the direction are stored relative to the Vuforia ground anchor, so its corrections
also move the route. Turning the camera does not move the partner. Turns and anchor corrections are
smoothed over about 0.3 s.

When AR tracking is lost, the partner is hidden and the workout continues. It returns when Vuforia finds
the same anchor again. A route workout never uses the fallback that follows the camera.

Limits:

- An error in the GPS fix, up to 20 m, moves the whole route.
- An error in the direction grows with the distance: 5 degrees are about 9 m at 100 m.
- AR drift is not corrected from later GPS fixes.
- Hills are ignored: the partner stays at the height of the ground at the calibration.
- If Vuforia never finds the anchor again, the partner stays hidden until a new workout.

## Saving a workout

**Save workout** in the summary reads today's totals with `GET /users/me/activity/`, adds the
distance and full minutes, and sends them back with `POST`. Steps stay unchanged. The POST
replaces the totals for the day, so every client must read them first. After a failure the
user can retry. After a success the workout cannot be saved again.

The Gymmer mobile app reloads the totals when it returns to the foreground, and again
before it saves its own activity.

## Android build and deep link

1. In `File > Build Profiles > Android`, enable `Development Build` if the backend uses HTTP.
2. Click `Build` and save the file as `Builds/GymmerAR.apk`. Git ignores APK files.
3. Turn on USB debugging on the phone and install:

```powershell
adb install -r Builds/GymmerAR.apk
```

**AR Workout** on the mobile Activity screen opens `gymmerar://workout`. The link carries no
data, so the user logs in to GymmerAR separately. Test the link without the mobile app:

```powershell
adb shell am start -W -a android.intent.action.VIEW -d gymmerar://workout
```

### Test the GPX workflow on a phone

Both development APKs are in `RGA/GymmerAR/Builds/`, which Git ignores. Build them again after code
changes. They need a 64-bit ARM phone.

| APK | Package | Backend address |
|---|---|---|
| `Gymmer-dev.apk` | `com.anonymous.mobile` | From `RAI/frontend/mobile/.env` at build time |
| `GymmerAR-dev.apk` | `com.gymmer.gymmerar` | `androidBaseUrl` in `ApiConfig.asset`, by default `http://127.0.0.1:8000` |

**Build**

- GymmerAR: as above, with `Development Build` enabled and the name `GymmerAR-dev.apk`.
- Gymmer: see [Android build](../../RAI/README.md#android-build) in the RAI README.

The current `Gymmer-dev.apk` has a placeholder instead of a Google Maps key, so its maps should stay blank.
Everything else can be tested. For maps, [configure a key](../../RAI/README.md#google-maps-key) and build again.

**Install** from `RGA/GymmerAR`, with USB debugging on:

```powershell
adb install -r Builds/GymmerAR-dev.apk
adb install -r Builds/Gymmer-dev.apk
adb push ../../RAI/frontend/mobile/tests/lake-loop.gpx /sdcard/Download/
```

If Android reports `INSTALL_FAILED_UPDATE_INCOMPATIBLE`, uninstall the old app first. This deletes its
data on the phone.

**Connect the backend**

1. Start the MQTT broker with `docker compose up -d` in `NPO`, and the backend with `--host 0.0.0.0`.
2. Connect the phone to the same Wi-Fi as the computer. Gymmer uses the LAN address from its `.env`, so
   build it again when the address changes. Allow ports 8000 and 9001 in the Windows firewall.
3. Open `http://<computer address>:8000/docs` in the phone browser to check the connection.
4. For GymmerAR, connect USB and run `adb reverse tcp:8000 tcp:8000`.

GymmerAR needs the backend only for login and saving. Outdoors: log in with USB connected, unplug, do the
workout, and **do not close the app**. Then connect USB, run `adb reverse` again and tap **Save workout**.

**Test**

1. In Gymmer, import `lake-loop.gpx` on the Activity screen and tap **Start as activity**.
2. GymmerAR shows `Route received: 4.58 km`. Log in, enter a pace and start.
3. Go to the route start and calibrate as in [Geographical placement](#geographical-placement).

`lake-loop.gpx` is generated and does not follow a real path. For an outdoor test, record or draw a short
GPX route at a safe place near you. The complete list of open checks is in
[Verification results](#verification-results).

### Imported route handoff

**Status:** GymmerAR receives, validates and keeps the route, and the Partner scene uses it. See
[Route workout](#route-workout).

**Start as activity** on an imported route in the mobile app sends an explicit Android intent.
`gymmerar://workout` stays the link for free workouts and still carries no data.

| Field | Value |
|---|---|
| Component | `com.gymmer.gymmerar/com.unity3d.player.UnityPlayerGameActivity` |
| Action | `com.gymmer.gymmerar.action.START_ROUTE` |
| Data | `content://` URI of one GPX file, at most 5 MiB |
| MIME type | `application/gpx+xml` |
| Flags | `FLAG_GRANT_READ_URI_PERMISSION` |
| Extras | None. The intent carries no route name, user data or token |

The file is the original GPX file, which the mobile app validated with the same rules as
`GpxParser`. It stays in the private cache of the mobile app. The URI is opaque: its authority
differs between Expo Go and a standalone build, so do not check or parse it.

How GymmerAR receives it:

- The intent filter in `Assets/Plugins/Android/AndroidManifest.xml` accepts the action and MIME type.
  Without it, Android 13 and later do not deliver the intent.
- `RouteReceiver` checks the intent when the app starts and each time it returns to the foreground.
  The activity is `singleTask`, so a running app gets the new intent there. Each intent is used once.
- `RouteIntent.java` accepts only `content://` and reads the file at once, because the permission is
  temporary. It stops after 5 MiB. Any app can send this intent, so `GpxParser` validates the file.
- `SelectedRoute` keeps the GPX file in memory through login and scene changes, until the app closes.
  A new route replaces it, and opening `gymmerar://workout` clears it.
- During an active workout, a new route is not read and nothing changes.
- A short Android message shows the result. After an error, the previous route stays selected.

To simulate a route in the editor, enter Play Mode and choose
`Gymmer > Simulate Received GPX Route...`. The Console shows the message. This skips only the Android
intent and file access. `RAI/frontend/mobile/tests/lake-loop.gpx` is a sample route.

To test the intent filter on a phone without the mobile app:

```powershell
adb shell am start -W -n com.gymmer.gymmerar/com.unity3d.player.UnityPlayerGameActivity `
    -a com.gymmer.gymmerar.action.START_ROUTE -t application/gpx+xml -d content://missing/route.gpx
```

GymmerAR must open and show "Route not received. The file cannot be used."

The user logs in to GymmerAR separately, as for a free workout.

During a build Vuforia temporarily creates `Assets/VuforiaLicense.cs` with the license key.
Do not commit it.

## Edit Mode tests

In Unity: `Window > General > Test Runner > EditMode > Run All`. From PowerShell in
`RGA/GymmerAR`, with the project closed in Unity:

```powershell
$unity = "C:\Program Files\Unity\Hub\Editor\6000.6.11f1\Editor\Unity.exe"
& $unity -batchmode -nographics -projectPath $PWD -runTests -testPlatform EditMode `
    -testResults "$env:TEMP\gymmerar-tests.xml" -logFile "$env:TEMP\gymmerar-tests.log" | Out-Null
$LASTEXITCODE # 0: all tests passed
```

The tests need no phone, GPS or backend.

## Verification results

Results are from 2026-12-24, and those of the GPX workflow from 2026-12-25.

**Automated and simulated**

| Check | Result |
|---|---|
| Edit Mode tests at `dec98d9` | 168 of 168 passed |
| Mobile tests at `dec98d9` (`npm test`) | 16 of 16 passed |
| Android intent in both development APKs: action, MIME type, package and activity | Match |
| GPX workflow in the editor with simulated GPS and AR tracking: receive, login, calibrate, finish, save | Passed |
| Simulated 400 m route (generated GPS fixes, part of the Edit Mode tests) | Passed |
| Login and saving a simulated 200 m, 2:30 workout to a local backend, from the editor | Passed: 1000.5 m became 1200.5 m, 12 min became 14 min, 4321 steps unchanged |

**Samsung Galaxy A35 5G (SM-A356B), development APKs**

| Check | Result |
|---|---|
| Login against the local backend, AR camera, partner on the ground (`82173d7`) | Passed |
| **AR Workout** opens GymmerAR from the mobile app; a second launch reuses the running app | Passed |
| Message when no app handles the link (an older GymmerAR without the link was installed) | Passed |
| AR launch is blocked during a mobile activity | Passed |
| Mobile totals refresh after returning from GymmerAR (totals changed through the API) | Passed |
| Mobile activity keeps totals that changed while it was running (changed through the API) | Passed |

The mobile app ran in Expo Go for these tests.

**Pending, not tested**

*GPX route, indoors*

- [ ] Both development APKs start, and login works in both.
- [ ] Import from local storage and from a cloud provider. Map preview with a real Google Maps key.
- [ ] **Start as activity** with GymmerAR closed, already running, before login and after login.
- [ ] A second route replaces the first. A route sent during an active workout changes nothing.
- [ ] Reopening GymmerAR from recent apps does not receive the old route again.
- [ ] An unreadable file shows an error. A file close to 5 MiB does not freeze the app for long.
- [ ] **AR Workout** still opens a free workout without a route.
- [ ] New texts and buttons fit on the screen.

*GPX route, outdoors*

- [ ] The distance to the route start is correct, and calibration is offered only near it.
- [ ] The time starts with **Confirm direction**.
- [ ] The partner stands on the real path, turns in corners and stays in place when the camera turns.
- [ ] The partner hides when the camera is covered and returns to the right place. Time continues.
- [ ] Leaving the route by more than 25 m shows `Off route`.
- [ ] A loop does not finish at its start and finishes at its end.
- [ ] AR drift over a long route, and tracking while running.
- [ ] The saved distance and time are correct in Gymmer.

*Other*

- Physical 400 m test: walk or run a measured 400 m outdoors and compare distance, time and pace.
  The simulated route does not prove real GPS accuracy.
- Partner movement during a real workout on the phone.
- Saving a real AR workout on the phone and seeing it in the mobile app.
- Release build with an HTTPS backend.

## Known limitations

- **Foreground-only GPS:** keep the app open and the screen on during a workout. Movement in the
  background is not tracked. The next fix is joined to the last one by a straight line.
- **Concurrent updates:** the backend replaces daily totals. If two clients save at the same
  moment, one update can be lost.
- **Unsaved workouts:** a workout exists only in memory. It is lost when the app closes, a new
  workout starts, or an expired session forces a new login.
- **Midnight:** a workout counts towards the day on which it is saved.
- **Returning to Gymmer:** GymmerAR has no return button and Android Back does nothing. Use
  Android's app switcher.
- **Mobile TypeScript errors:** `tsc --noEmit` in `RAI/frontend/mobile` reports 11 existing errors
  in `_layout.tsx`, `edit-profile.tsx`, `notifications.tsx`, `permissions.tsx` and
  `healthService.ts`. They are unrelated to the AR integration; `activity.tsx` has none.
