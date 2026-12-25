# 🏋️ Gymmer - College Project Assignment

## 📖 Overview
**Gymmer** is a comprehensive multi-tier application designed to handle gym and fitness management. It spans several domains of software engineering, incorporating a mobile app, a web dashboard, and computer vision capabilities—specifically featuring photo recognition for both food and gym machines.

## 📸 Gallery
![App Screenshot 1](img/image.png)

## 🛠️ Tech Stack
* **Frontend (Web):** React, JavaScript, TypeScript
* **Frontend (Mobile):** React Native
* **Backend:** Python, FastAPI
* **Containerization:** Docker, Docker Compose

## 📂 Repository Structure
* **`NPO/`** - Advanced Object-Oriented Programming components.
* **`ORV/`** - Computer Vision implementations, including the food and machine recognition algorithms.
* **`RAI/`** - Core application directory containing the Web App, Mobile App, and the Python Backend.
* **`docs/`** - Relevant project documentation and assignment instructions.

## ⚙️ Prerequisites
Ensure your local environment has the following installed:
* Docker and Docker Compose
* Node.js & npm 
* Python 3.x

## 🚀 Getting Started

The project is fully containerized. To initialize the application and start all the Docker containers, use the provided Python setup script:

### Primary Method: Python Setup Script
1. Clone the repository: `git clone https://github.com/zanemersic/Project-Assignment-Gymmer.git`
2. Navigate into the directory: `cd Project-Assignment-Gymmer`
3. Run the setup script: `python start_project.py`

The script first checks that Docker, Docker Compose and Node.js are available and that the Docker daemon is running. It then asks for the values of any missing `.env` files (`NPO/.env`, `ORV/.env`, `RAI/backend/.env`, `RAI/frontend/mobile/.env`) and creates them. Existing `.env` files are never changed. Enter the MongoDB password as is, because the script URL-encodes it.

This script will automatically execute and spin up all necessary Docker containers for the project.

| Option | Effect |
|---|---|
| `--setup` | Create missing `.env` files, then exit without starting services |
| `--build` | Rebuild the Docker images. Use it after changes to a Dockerfile, to `requirements.txt`, to the web `package.json` or to `PPR` |
| `--no-mobile` | Start only the Docker services. Node.js and the mobile `.env` file are then not needed |
| `--expo-port PORT` | Port of the Expo server, `8081` by default |

Expo starts in Expo Go LAN mode, so the phone must be on the same network. `npm ci` runs only when the mobile dependencies are missing or `package-lock.json` has changed.

**Network.** The web app calls the API on port 8000 of the computer that serves the page. To use another API, set `VITE_API_BASE_URL` in the shell or in `RAI/frontend/web/.env`. In Docker, the backend finds ORV and the MQTT broker through `RAI/backend/docker.env`. `ORV_API_URL` and `MQTT_BROKER_HOST` in `RAI/backend/.env` override those defaults, for example for ORV on another computer.

### Docker Compose
If you prefer to run the containers manually, use the following command from the root directory:
`docker-compose up --build`

## 👨‍💻 Development & CI/CD
Code quality is enforced via Git hooks managed by Husky. Continuous integration standards are automatically checked upon code pushes using GitHub Actions workflows located in `.github/workflows/`.

## 📄 License
This project is available under the [MIT License](LICENSE).
