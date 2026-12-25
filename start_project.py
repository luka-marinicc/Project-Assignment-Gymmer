import argparse
import getpass
import hashlib
import os
import subprocess
import platform
import re
import shutil
import sys
import socket
import time
import warnings
from pathlib import Path
from urllib.parse import quote

PROJECT_ROOT = Path(__file__).resolve().parent
ENV_FILES = ["NPO/.env", "ORV/.env", "RAI/backend/.env", "RAI/frontend/mobile/.env"]
MOBILE_DIR = "RAI/frontend/mobile"
MONGO_HOST = "rai.fnzoqrv.mongodb.net"
CHECK_TIMEOUT = 20

def get_default_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"

def find_executable(name):
    # On Windows, name the launcher type explicitly: npm and npx also ship as a shell script
    # that Windows cannot run, and as npm.ps1, which the PowerShell execution policy may block.
    if platform.system() == "Windows":
        return shutil.which(name + ".exe") or shutil.which(name + ".cmd")
    return shutil.which(name)

def write_env(name, content):
    path = PROJECT_ROOT / name
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        # "x" refuses to open an existing path, so a file can never be overwritten.
        # Mode 0600 applies from creation on Linux. Windows keeps the folder's permissions.
        with open(path, "x", encoding="utf-8", opener=lambda p, flags: os.open(p, flags, 0o600)) as f:
            f.write(content)
    except FileExistsError:
        sys.exit(f"ERROR: {path} already exists or is not a regular file. It was not changed. "
                 "Check it, then run this script again.")
    print(f"Created: {path}")

def prompt_required(read, prompt):
    while not (value := read(prompt)).strip():
        print("A value is required.")
    return value

def build_mongo_uri(username, password):
    return f"mongodb+srv://{quote(username, safe='')}:{quote(password, safe='')}@{MONGO_HOST}/?appName=RAI"

def setup_envs(mobile=True):
    print("\n--- Environment Setup (.env) ---")
    missing = [name for name in ENV_FILES if not (PROJECT_ROOT / name).is_file()
               and (mobile or not name.startswith(MOBILE_DIR))]
    if not missing:
        print("All required .env files already exist. Skipping setup.\n")
        return

    print("Missing files: " + ", ".join(missing))
    print("Existing .env files will not be changed.")

    # Ask for everything first, so cancelling a prompt leaves no files behind.
    contents = {}
    if {"NPO/.env", "RAI/frontend/mobile/.env"} & set(missing):
        default_ip = get_default_ip()
        ip_address = input(f"Enter your local IP address [{default_ip}]: ").strip() or default_ip
        contents["NPO/.env"] = f"MQTT_BROKER_HOST={ip_address}\nMQTT_PORT=1883\n"
        contents["RAI/frontend/mobile/.env"] = f"""EXPO_PUBLIC_API_URL=http://{ip_address}:8000
EXPO_PUBLIC_MQTT_BROKER_URL={ip_address}
EXPO_PUBLIC_MQTT_PORT=9001
"""

    if "RAI/backend/.env" in missing:
        mongo_user = prompt_required(input, "Enter MongoDB username: ").strip()
        # Without a terminal getpass would echo the password, so treat its warning as an error.
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            mongo_pass = prompt_required(
                getpass.getpass, "Enter MongoDB password (hidden, type it as is, not URL-encoded): ")
        # ORV_API_URL and MQTT_BROKER_HOST are left out on purpose: Docker takes them from
        # RAI/backend/docker.env and a native backend uses the localhost defaults in config.py.
        contents["RAI/backend/.env"] = f"""MONGO_URI={build_mongo_uri(mongo_user, mongo_pass)}
DB_NAME=gymmer
TEST_DB_NAME=rai_test_local
MQTT_PORT=1883
"""

    if "ORV/.env" in missing:
        roboflow_key = input("Enter ROBOFLOW_API_KEY for ORV (optional, press Enter to skip): ").strip()
        # Docker Compose needs the file even when there is no key.
        contents["ORV/.env"] = f"ROBOFLOW_API_KEY={roboflow_key}\n" if roboflow_key else ""

    for name in missing:
        write_env(name, contents[name])
    print("All .env files are ready!\n")

def warn_loopback_endpoints():
    """Inside the backend container, localhost is the container itself, not this computer."""
    for line in (PROJECT_ROOT / "RAI/backend/.env").read_text(encoding="utf-8-sig").splitlines():
        key, _, value = line.partition("=")
        key = key.removeprefix("export ").strip()
        if key in ("ORV_API_URL", "MQTT_BROKER_HOST") and re.match(
                r"""\s*["']?(https?://)?(localhost|127\.[\d.]+|\[?::1\]?)(?![\w.-])""", value):
            print(f"WARNING: {key} in RAI/backend/.env points to localhost, which does not work from the "
                  "backend container. Remove the line to use the Docker default, or use a LAN address.")

def check_command(cmd, problem, hint):
    """Exit with the hint if cmd fails. Its own error output stays visible to the user."""
    try:
        code = subprocess.run(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                              timeout=CHECK_TIMEOUT).returncode
    except subprocess.TimeoutExpired:
        sys.exit(f"ERROR: {problem} (no response within {CHECK_TIMEOUT} seconds).\n{hint}")
    except OSError as e:
        sys.exit(f"ERROR: {problem} ({e}).\n{hint}")
    if code != 0:
        sys.exit(f"ERROR: {problem}.\n{hint}")

def check_prerequisites(mobile=True):
    print("\n--- Checking Prerequisites ---")
    windows = platform.system() == "Windows"
    docker_hint = ("Install Docker Desktop: https://docs.docker.com/desktop/setup/install/windows-install/"
                   if windows else "Install Docker Engine: https://docs.docker.com/engine/install/")
    node_hint = ("Install Node.js LTS, which includes npm and npx: https://nodejs.org/"
                 if windows else
                 "Install Node.js LTS with npm and npx from your package manager or https://nodejs.org/")
    hints = {"docker": docker_hint}
    if mobile:
        hints.update(node=node_hint, npm=node_hint, npx=node_hint)

    missing = [name for name in hints if find_executable(name) is None]
    if missing:
        steps = "\n".join(dict.fromkeys(hints[name] for name in missing))
        sys.exit(f"ERROR: Not found on PATH: {', '.join(missing)}.\n{steps}\n"
                 "Then open a new terminal and run this script again.")

    docker = find_executable("docker")
    check_command(
        [docker, "compose", "version"],
        "Docker Compose v2 ('docker compose') is not available",
        "Update Docker Desktop, which includes Compose." if windows else
        "Install the Compose plugin: https://docs.docker.com/compose/install/linux/")
    # Unlike "docker info", this fails on every Docker version when the daemon is unreachable.
    check_command(
        [docker, "version", "--format", "{{.Server.Version}}"],
        "Cannot connect to the Docker daemon",
        "Start Docker Desktop, wait until it reports that the engine is running, then try again." if windows else
        "Start it with 'sudo systemctl start docker' (or start Docker Desktop).\n"
        "If the error above says 'permission denied', run 'sudo usermod -aG docker $USER', "
        "then log out and back in.")
    print("All prerequisites are available.")

def run_cmd(cmd, cwd=".", wait=True):
    print(f"Running in '{cwd}': {' '.join(cmd)}")
    
    cmd = [find_executable(cmd[0]) or cmd[0], *cmd[1:]]
    cwd = PROJECT_ROOT / cwd
    if wait:
        subprocess.run(cmd, cwd=cwd, check=True)
    else:
        return subprocess.Popen(cmd, cwd=cwd)

def install_mobile_dependencies():
    """Run npm ci unless node_modules was installed from the current lockfile."""
    mobile = PROJECT_ROOT / MOBILE_DIR
    lock_hash = hashlib.sha256((mobile / "package-lock.json").read_bytes()).hexdigest()
    # npm ci deletes node_modules first, so a failed install also removes this marker.
    marker = mobile / "node_modules" / ".gymmer-lock-hash"
    if marker.is_file() and marker.read_text(encoding="utf-8") == lock_hash:
        print("Mobile dependencies are up to date. Skipping npm ci.")
        return
    run_cmd(["npm", "ci"], cwd=MOBILE_DIR)
    marker.write_text(lock_hash, encoding="utf-8")

def port_number(value):
    port = int(value)
    if not 1 <= port <= 65535:
        raise argparse.ArgumentTypeError("must be between 1 and 65535")
    return port

def parse_args(argv=None):
    parser = argparse.ArgumentParser(description="Configure and start the Gymmer services.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--setup", action="store_true",
                      help="create missing .env files, then exit without starting services")
    mode.add_argument("--build", action="store_true",
                      help="rebuild the Docker images, needed after Dockerfile, dependency or PPR changes")
    parser.add_argument("--no-mobile", action="store_true", help="use only the Docker services, without Expo")
    parser.add_argument("--expo-port", type=port_number, default=8081, metavar="PORT",
                        help="port of the Expo server (default: %(default)s)")
    return parser.parse_args(argv)

def main(argv=None):
    args = parse_args(argv)
    mobile = not args.no_mobile
    try:
        if not args.setup:
            check_prerequisites(mobile)
        setup_envs(mobile)
        if args.setup:
            return
        warn_loopback_endpoints()
    except KeyboardInterrupt:
        sys.exit("\nSetup cancelled. No services were started.")
    except (EOFError, getpass.GetPassWarning):
        sys.exit("\nERROR: Missing .env values must be entered in an interactive terminal. "
                 "Run this script in one, or create the files from the example files next to them.")
    except OSError as e:
        sys.exit(f"\nERROR: Could not read or create a .env file: {e}\nCheck the folder permissions and free disk space.")

    processes = []

    try:
        print("\n--- Starting NPO Docker Services ---")
        run_cmd(["docker", "compose", "up", "-d"], cwd="NPO")

        print("\n--- Starting RAI & ORV Docker Containers ---")
        # Without renewed volumes, the web container keeps its old node_modules after a rebuild.
        build_flags = ["--build", "--renew-anon-volumes"] if args.build else []
        run_cmd(["docker", "compose", "up", "-d", *build_flags], cwd=".")

        if mobile:
            print("\n--- Preparing RAI Mobile Frontend (Native Expo) ---")
            install_mobile_dependencies()
            processes.append(run_cmd(["npx", "expo", "start", "--go", "--lan", "--port", str(args.expo_port)],
                                     cwd=MOBILE_DIR, wait=False))

        print("\nWaiting for all containers and services to initialize... (8 seconds)")
        time.sleep(8)

        local_ip = get_default_ip()
        
        print("\n" + "="*60)
        print("✅ ALL SYSTEMS ARE RUNNING IN DOCKER!")
        print("="*60)
        print("You can access the services at the following URLs:\n")
        print(f"RAI Backend API Docs:   http://localhost:8000/docs")
        print(f"ORV API Docs:           http://localhost:8001/docs")
        print(f"Web Frontend (Local):   http://localhost:5173")
        print(f"Web Frontend (Network): http://{local_ip}:5173")
        if mobile:
            print(f"Mobile API Target:      http://{local_ip}:8000")
            print("\nMobile Frontend:")
            print("Check the Expo logs above to scan the QR code with your phone.")
        print("\nHow to stop:")
        print("Press CTRL+C in this terminal to safely stop all containers and processes.")
        print("="*60 + "\n")
        
        for p in processes:
            p.wait()

    except KeyboardInterrupt:
        print("\n\n Stopping processes and shutting down Docker containers...")
        # Terminate Expo
        for p in processes:
            p.terminate()
        
        # Shutdown Root Docker containers
        print("\nShutting down RAI & ORV containers...")
        run_cmd(["docker", "compose", "down"], cwd=".")
        
        # Shutdown NPO Docker containers
        print("\nShutting down NPO containers...")
        run_cmd(["docker", "compose", "down"], cwd="NPO")
        
        print("\n✅ All processes and containers successfully stopped.")
    except Exception as e:
        print(f"\n❌ An error occurred: {e}")
        for p in processes:
            p.terminate()
        run_cmd(["docker", "compose", "down"], cwd=".")
        run_cmd(["docker", "compose", "down"], cwd="NPO")

if __name__ == "__main__":
    main()