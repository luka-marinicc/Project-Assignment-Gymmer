# GymmerAR

Unity Android AR project for Gymmer.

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
5. Optional: add your own Basic license key in `Window > Vuforia Configuration`.
   The key is saved in `Assets/Resources/VuforiaConfiguration.asset`, which Git ignores.
   Never commit license keys.

## Scenes

Build order: `Login`, `Trainer`, `Partner` (in `Assets/Scenes`).
`Trainer` and `Partner` use a Vuforia `ARCamera`. `Login` is a normal Unity scene.
