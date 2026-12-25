"""Run with: python -m unittest test_start_project"""
import contextlib
import getpass
import io
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from urllib.parse import unquote_plus, urlsplit

import start_project as sp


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
        self.input.side_effect = ["", "", "user@x", "key"]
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
        self.assertEqual(list(env), ["MONGO_URI", "DB_NAME", "TEST_DB_NAME", "ORV_API_URL",
                                     "MQTT_BROKER_HOST", "MQTT_PORT"])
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
                    sp.main()
                self.assertEqual(self.existing(), [])

    def assert_prerequisite_error(self, *patterns):
        for system in ("Windows", "Linux"):
            with self.subTest(system=system), mock.patch.object(sp.platform, "system", return_value=system):
                with self.assertRaises(SystemExit) as caught:
                    sp.main()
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


if __name__ == "__main__":
    unittest.main()
