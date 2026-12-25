"""Run with: python -m unittest test_start_project"""
import contextlib
import getpass
import io
import json
import os
import shutil
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from urllib.parse import unquote_plus, urlsplit

import start_project as sp

REPO = Path(__file__).resolve().parent
real_run, real_which = subprocess.run, shutil.which


class StartProjectTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.input = mock.Mock(side_effect=AssertionError("unexpected prompt"))
        self.getpass = mock.Mock(side_effect=AssertionError("unexpected password prompt"))
        self.run = mock.Mock(return_value=mock.Mock(returncode=0))
        self.out = io.StringIO()
        for patch in (
            mock.patch.object(sp, "PROJECT_ROOT", self.root),
            mock.patch.object(sp, "get_default_ip", return_value="192.0.2.1"),
            mock.patch("builtins.input", self.input),
            mock.patch.object(sp.getpass, "getpass", self.getpass),
            mock.patch.object(sp.subprocess, "run", self.run),
            mock.patch.object(sp.subprocess, "Popen", side_effect=AssertionError("service started")),
            mock.patch.object(sp.shutil, "which", side_effect=lambda name: name),
            contextlib.redirect_stdout(self.out),
        ):
            patch.__enter__()
            self.addCleanup(patch.__exit__, None, None, None)

    def create(self, *names):
        for name in names:
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(f"KEEP={name}\n")

    def assert_kept(self, *names):
        for name in names:
            self.assertEqual((self.root / name).read_text(), f"KEEP={name}\n")

    def existing(self):
        return [name for name in sp.ENV_FILES if (self.root / name).exists()]

    def test_all_present_prompts_for_nothing(self):
        self.create(*sp.ENV_FILES)
        sp.setup_envs()
        self.assert_kept(*sp.ENV_FILES)

    def test_only_orv_missing_asks_only_for_its_key(self):
        others = [name for name in sp.ENV_FILES if name != "ORV/.env"]
        self.create(*others)
        self.input.side_effect = [""]
        sp.setup_envs()
        self.assertEqual((self.root / "ORV/.env").read_text(), "")
        self.assert_kept(*others)

    def test_only_mobile_missing_asks_only_for_ip(self):
        others = sp.ENV_FILES[:3]
        self.create(*others)
        self.input.side_effect = ["192.0.2.9"]
        sp.setup_envs()
        self.assertIn("EXPO_PUBLIC_API_URL=http://192.0.2.9:8000\n",
                      (self.root / "RAI/frontend/mobile/.env").read_text())
        self.assert_kept(*others)

    def test_all_missing_works_from_another_directory(self):
        password = " p@ss:/?#%$ +š"
        self.input.side_effect = ["", "", "user@x", "key"]  # IP, empty then valid username, ORV key
        self.getpass.side_effect = ["", password]
        cwd = os.getcwd()
        with tempfile.TemporaryDirectory() as elsewhere:
            os.chdir(elsewhere)
            try:
                sp.setup_envs()
                self.assertEqual(os.listdir(elsewhere), [])
            finally:
                os.chdir(cwd)
        self.assertEqual(self.existing(), sp.ENV_FILES)
        env = dict(line.split("=", 1) for line in (self.root / "RAI/backend/.env").read_text().splitlines())
        self.assertEqual(list(env), ["MONGO_URI", "DB_NAME", "TEST_DB_NAME", "MQTT_PORT"])
        uri = urlsplit(env["MONGO_URI"])
        self.assertEqual((unquote_plus(uri.username), unquote_plus(uri.password)), ("user@x", password))
        self.assertEqual((uri.scheme, uri.hostname, uri.query), ("mongodb+srv", sp.MONGO_HOST, "appName=RAI"))
        self.assertNotIn(password, self.out.getvalue())
        self.assertNotIn(uri.password, self.out.getvalue())

    def test_plain_credentials_give_the_same_uri_as_before(self):
        self.assertEqual(sp.build_mongo_uri("user", "Secret1"),
                         "mongodb+srv://user:Secret1@rai.fnzoqrv.mongodb.net/?appName=RAI")

    def test_write_env_never_overwrites(self):
        self.create("NPO/.env")
        with self.assertRaisesRegex(SystemExit, "was not changed"):
            sp.write_env("NPO/.env", "NEW=1\n")
        self.assert_kept("NPO/.env")

    def test_cancelled_or_unsafe_prompt_creates_nothing(self):
        for error, message in ((KeyboardInterrupt, "cancelled"), (EOFError, "interactive terminal"),
                               (getpass.GetPassWarning, "interactive terminal")):
            with self.subTest(error=error.__name__):
                self.input.side_effect = ["", "user"]
                self.getpass.side_effect = error
                with self.assertRaisesRegex(SystemExit, message):
                    sp.main([])
                self.assertEqual(self.existing(), [])

    def assert_prerequisite_error(self, *patterns):
        for system in ("Windows", "Linux"):
            with self.subTest(system=system), mock.patch.object(sp.platform, "system", return_value=system):
                with self.assertRaises(SystemExit) as caught:
                    sp.main([])
                for pattern in (*patterns, "Docker Desktop" if system == "Windows" else "Linux|linux|systemctl|Engine"):
                    self.assertRegex(str(caught.exception), pattern)
        self.assertEqual(self.existing(), [])

    def test_missing_executables_are_reported_together(self):
        with mock.patch.object(sp.shutil, "which", return_value=None):
            self.assert_prerequisite_error("docker, node, npm, npx", "nodejs.org")
        self.run.assert_not_called()

    def test_compose_unavailable(self):
        self.run.return_value.returncode = 1
        self.assert_prerequisite_error("Docker Compose v2")

    def test_daemon_unreachable(self):
        self.run.side_effect = lambda cmd, **_: mock.Mock(returncode=int("compose" not in cmd))
        self.assert_prerequisite_error("Cannot connect to the Docker daemon")

    def test_daemon_check_is_bounded(self):
        def run(cmd, timeout, **_):
            if "compose" in cmd:
                return mock.Mock(returncode=0)
            raise subprocess.TimeoutExpired(cmd, timeout)
        self.run.side_effect = run
        self.assert_prerequisite_error("no response within 20 seconds")

    def test_commands_run_relative_to_the_script(self):
        sp.run_cmd(["docker", "compose", "up", "-d"], cwd="NPO")
        self.assertEqual(self.run.call_args.kwargs["cwd"], self.root / "NPO")

    def start(self, *argv, lock="lock 1"):
        """Run main with every process mocked. Returns the service commands, without the checks."""
        self.create(*[name for name in sp.ENV_FILES if not (self.root / name).exists()])
        mobile = self.root / sp.MOBILE_DIR
        (mobile / "package-lock.json").write_text(lock)

        def run(cmd, **_):
            if cmd[-1] == "ci":
                (mobile / "node_modules").mkdir(exist_ok=True)
            return mock.Mock(returncode=0)
        self.run.reset_mock()
        self.run.side_effect = run
        with mock.patch.object(sp.platform, "system", return_value="Linux"), \
                mock.patch.object(sp.subprocess, "Popen") as popen, \
                mock.patch.object(sp.time, "sleep", side_effect=[None, KeyboardInterrupt]):
            sp.main(list(argv))
        commands = [" ".join(call.args[0]) for call in self.run.call_args_list + popen.call_args_list]
        return [c for c in commands if "version" not in c and not c.endswith("down")]

    def test_default_start_does_not_rebuild_and_installs_once(self):
        up = ["docker compose up -d"] * 2
        expo = "npx expo start --go --lan --port 8081"
        self.assertEqual(self.start(), [*up, "npm ci", expo])
        self.assertEqual(self.start(), [*up, expo])
        self.assertEqual(self.start(lock="lock 2"), [*up, "npm ci", expo])

    def test_start_options(self):
        self.assertEqual(self.start("--build", "--expo-port", "8090"), [
            "docker compose up -d", "docker compose up -d --build --renew-anon-volumes",
            "npm ci", "npx expo start --go --lan --port 8090"])
        self.assertEqual(self.start("--no-mobile"), ["docker compose up -d"] * 2)

    def test_failed_install_is_retried(self):
        mobile = self.root / sp.MOBILE_DIR
        mobile.mkdir(parents=True)
        (mobile / "package-lock.json").write_text("lock")
        self.run.side_effect = subprocess.CalledProcessError(1, "npm")
        for _ in range(2):
            with self.assertRaises(subprocess.CalledProcessError):
                sp.install_mobile_dependencies()

    def test_no_mobile_needs_neither_node_nor_mobile_env(self):
        self.create(*sp.ENV_FILES[:3])
        with mock.patch.object(sp, "find_executable", side_effect=lambda n: n if n == "docker" else None):
            sp.check_prerequisites(mobile=False)
        sp.setup_envs(mobile=False)
        self.assertEqual(self.existing(), sp.ENV_FILES[:3])

    def test_setup_starts_and_checks_nothing(self):
        self.create(*sp.ENV_FILES[1:])
        self.input.side_effect = [""]
        sp.main(["--setup"])
        self.assertEqual(self.existing(), sp.ENV_FILES)
        self.run.assert_not_called()

    def test_invalid_options_are_rejected(self):
        for argv in (["--expo-port", "0"], ["--expo-port", "65536"], ["--expo-port", "x"], ["--setup", "--build"]):
            with self.subTest(argv=argv), contextlib.redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit):
                    sp.parse_args(argv)

    def test_windows_uses_cmd_launchers_without_a_shell(self):
        files = {"npm": "npm", "npm.cmd": "C:\\Program Files\\nodejs\\npm.cmd", "docker.exe": "docker.exe"}
        with mock.patch.object(sp.platform, "system", return_value="Windows"), \
                mock.patch.object(sp.shutil, "which", side_effect=files.get):
            sp.run_cmd(["npm", "ci"])
            self.assertEqual(self.run.call_args.args[0], [files["npm.cmd"], "ci"])
            self.assertFalse(self.run.call_args.kwargs.get("shell"))
            self.assertEqual(sp.find_executable("docker"), "docker.exe")

    @unittest.skipUnless(os.name == "posix", "POSIX permissions")
    def test_new_env_files_are_private(self):
        old_umask = os.umask(0)
        self.addCleanup(os.umask, old_umask)
        sp.write_env("RAI/backend/.env", "A=1\n")
        self.assertEqual(stat.S_IMODE((self.root / "RAI/backend/.env").stat().st_mode), 0o600)

    def test_loopback_warning_keeps_values_private(self):
        path = self.root / "RAI/backend/.env"
        path.parent.mkdir(parents=True)
        for value, warned in (("http://127.0.0.1:8001", True), ('"http://localhost:8001/ppr"', True),
                              ("http://192.0.2.5:8001/ppr", False), ("http://localhost.example:8001", False)):
            with self.subTest(value=value):
                path.write_text(f"MONGO_URI=secret\n# ORV_API_URL=http://localhost\nORV_API_URL={value}\n")
                self.out.seek(0)
                self.out.truncate()
                sp.warn_loopback_endpoints()
                self.assertEqual("ORV_API_URL" in self.out.getvalue(), warned)
                self.assertNotIn("secret", self.out.getvalue())


class NetworkConfigTest(unittest.TestCase):
    @unittest.skipUnless(real_which("docker"), "Docker is not installed")
    def test_compose_defaults_and_overrides(self):
        def config(backend_env, **shell):
            with tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                shutil.copy(REPO / "docker-compose.yml", root)
                (root / "RAI/backend").mkdir(parents=True)
                (root / "ORV").mkdir()
                (root / "ORV/.env").touch()
                shutil.copy(REPO / "RAI/backend/docker.env", root / "RAI/backend")
                (root / "RAI/backend/.env").write_text(backend_env)
                env = {k: v for k, v in os.environ.items() if k != "VITE_API_BASE_URL"} | shell
                result = real_run(["docker", "compose", "config", "--format", "json"], cwd=root, env=env,
                                  capture_output=True, text=True, timeout=60, check=True)
            return json.loads(result.stdout)["services"]

        services = config("MONGO_URI=x\n")
        backend = services["rai-backend"]
        self.assertEqual(backend["environment"], {
            "MONGO_URI": "x", "ORV_API_URL": "http://orv-api:8001", "MQTT_BROKER_HOST": "host.docker.internal"})
        self.assertIn("host-gateway", str(backend["extra_hosts"]))
        self.assertIsNone(services["rai-web"]["environment"].get("VITE_API_BASE_URL"))

        services = config("ORV_API_URL=http://192.0.2.5:8001/ppr\nMQTT_BROKER_HOST=192.0.2.6\n",
                          VITE_API_BASE_URL="https://api.example")
        self.assertEqual(services["rai-backend"]["environment"], {
            "ORV_API_URL": "http://192.0.2.5:8001/ppr", "MQTT_BROKER_HOST": "192.0.2.6"})
        self.assertEqual(services["rai-web"]["environment"]["VITE_API_BASE_URL"], "https://api.example")

    @unittest.skipUnless(real_which("node"), "Node.js is not installed")
    def test_web_api_url(self):
        source = (REPO / "RAI/frontend/web/src/config/api.js").read_text(encoding="utf-8")
        self.assertIn("import.meta.env", source)
        for configured, host, expected in (
            (None, "192.168.1.5", "http://192.168.1.5:8000"),
            (None, "localhost", "http://localhost:8000"),
            ("https://api.example/", "192.168.1.5", "https://api.example"),
        ):
            with self.subTest(configured=configured, host=host):
                env = json.dumps({"VITE_API_BASE_URL": configured} if configured else {})
                script = (f"const window = {{location: {{hostname: {json.dumps(host)}}}}};\n"
                          + source.replace("import.meta.env", f"({env})") + "\nconsole.log(API_BASE_URL);")
                result = real_run(["node", "--input-type=module"], input=script, capture_output=True,
                                  text=True, encoding="utf-8", timeout=30, check=True)
                self.assertEqual(result.stdout.strip(), expected)


if __name__ == "__main__":
    unittest.main()
