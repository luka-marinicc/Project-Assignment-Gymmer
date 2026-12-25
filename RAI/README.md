# RAI

RAI contains the web and mobile application with a shared backend API.

## Structure

- `backend/` - Python API and server
- `frontend/web` - React web application
- `frontend/mobile` - React Native mobile application

---

# Prerequisites

Before starting the project, make sure all required `.env` files are correctly configured.

Required locations:

```text
NPO/.env
RAI/backend/.env
RAI/frontend/mobile/.env
```

If any of these files are missing or incorrectly configured, parts of the system may not work correctly.

---

# Start NPO Services

Navigate to the NPO project and start all required Docker services:

```bash
cd NPO

docker compose up -d
```

Verify that all containers are running before continuing.

---

# Run Backend

Navigate to the backend directory:

```bash
cd backend
```

Create a virtual environment:

```bash
python -m venv .venv
```

Activate the virtual environment:

### Linux/macOS

```bash
source .venv/bin/activate
```

### Windows

```bash
.venv\Scripts\activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Optional development dependencies:

```bash
pip install -r requirements-dev.txt
```

Start the backend server:

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

> The `--host 0.0.0.0` option allows access from other devices on the network and is required for mobile development and tunneling.

After startup the API should be available at:

```text
http://localhost:8000
```

API documentation:

```text
http://localhost:8000/docs
```

---

# Run Frontend

## Web Application

```bash
cd frontend/web

npm install

npm run dev
```

---

## Mobile Application

```bash
cd frontend/mobile

npm install

npx expo start
```

If testing on a physical device from another network, you can use:

```bash
npx expo start --tunnel
```

### Import a GPX route

On the **Activity** screen:

1. **Import route** opens the document picker. The file can have any name or type, but it must be
   GPX 1.0 or 1.1, at most 5 MiB, with one continuous track or route.
2. The card shows the route name, the distance and a map with the start and finish.
3. **Replace route** imports another file. If the user cancels or the file is invalid, the current
   route stays. **Remove route** clears it. The route is also lost when the app restarts.
4. **Start as activity** (Android) sends the file to GymmerAR. During a mobile activity it is
   blocked, the same as **AR Workout**.

GymmerAR receives the route but does not use it in a workout yet. If GymmerAR is missing or too old,
the app usually asks the user to install or update it.
The [handoff contract](../RGA/GymmerAR/README.md#imported-route-handoff) describes the intent.
**AR Workout** still opens a free workout.

### Android build

The app uses native modules. After they change, rebuild an installed app; a JavaScript reload is
not enough. Expo Go already contains these modules.

A local build needs JDK 17 and, from the Android SDK Manager with accepted licences:

- Android SDK Platform 36
- Build-Tools 36.0.0 and 35.0.0
- NDK 27.1.12297006 and CMake 3.22.1

Set `JAVA_HOME` and `ANDROID_HOME`, connect a phone with USB debugging and run in `frontend/mobile`:

```bash
npx expo run:android
```

Git ignores the generated `android` folder.

### Google Maps key

Expo Go has its own key. Every other Android build needs one for the Live Route map and the route
preview. **The project does not configure a key yet**, so maps will not work in such a build.

1. In Google Cloud, enable **Maps SDK for Android** and create an API key.
2. Restrict the key to that API and to the Android package `com.anonymous.mobile` with the SHA-1
   of the signing certificate. The key can be read from the APK, so the restriction protects it.
3. Add `GOOGLE_MAPS_API_KEY=...` to `frontend/mobile/.env`, which Git ignores. Do not put the key
   in `app.json` and do not use the `EXPO_PUBLIC_` prefix.
4. Create `frontend/mobile/app.config.js`, which extends `app.json`:

   ```js
   module.exports = ({ config }) => ({
     ...config,
     android: {
       ...config.android,
       config: { googleMaps: { apiKey: process.env.GOOGLE_MAPS_API_KEY } },
     },
   });
   ```

5. Run `npx expo prebuild --platform android` and build again.

### Mobile tests

```bash
npm test
```

The tests need Node 22.18 or later, but no phone or backend. `tests/route-workflow.test.mjs` runs
the real Activity screen with one GPX route, from import to the Android intent. It replaces the
native modules, the network and the login. CI does not run these tests yet.

**Pending on a physical Android phone**

- Pick a GPX file from local storage and from a cloud provider.
- Map preview: fit, markers, zoom, and panning inside the scrolling screen.
- Speed with a file close to 5 MiB.
- **Start as activity** without GymmerAR and with a version that has no receiver.
- **Start as activity** with a current GymmerAR: cold start, GymmerAR already running, and a second
  route after returning to the mobile app.
- Maps in a build with its own Google Maps key.

---

# Tunneling

## Backend API Tunnel

Expose the backend running on port `8000`:

```bash
npx localtunnel --port 8000
```

After the tunnel is created, update the backend API URL in the mobile application's `.env` file if required.

---

# Full Startup Order

For the smoothest setup, follow this order:

1. Configure all required `.env` files.
2. Start Docker services in the `NPO` project.
3. Start the RAI backend.
4. Verify the backend is reachable via `http://localhost:8000/docs`.
5. Start the mobile or web frontend.
6. If testing on external devices, create a tunnel and update environment variables accordingly.
