"""Tests for selecting computers from a hostfile and for running without the remote ones.

Run from the PPR directory: python3 -m unittest discover -s tests -v
"""

import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from test_contrast_mpi import EXPECTED_VALUES, INPUT_VALUES, PPR_DIR, PROGRAM, make_ppm

sys.path.insert(0, str(PPR_DIR))
from image_runner import available_hosts, correct_contrast, read_hosts

# Replaces ssh: only computers named online-* respond, and they run the command on this computer.
FAKE_SSH = """#!/bin/sh
while [ "$1" != "--" ]; do shift; done
case "$2" in
    online-*) exec sh -c "$3" ;;
    *) exit 255 ;;
esac
"""
HEIGHT = 5


class DistributedTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        subprocess.run(["make"], cwd=PPR_DIR, check=True, capture_output=True)

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.directory = Path(directory.name)
        self.hostfile = self.directory / "hosts"

        ssh = self.directory / "ssh"
        ssh.write_text(FAKE_SSH)
        ssh.chmod(0o755)
        path = mock.patch.dict(os.environ, PATH=f"{self.directory}:{os.environ['PATH']}")
        path.start()
        self.addCleanup(path.stop)

    def test_hostfile_parsing(self):
        self.hostfile.write_text("# computers\n\nlocalhost slots=2  # this computer\n"
                                 "  worker max_slots=8 slots = 4\n   # comment\nlast\n")
        self.assertEqual([(host.name, host.slots) for host in read_hosts(self.hostfile)],
                         [("localhost", 2), ("worker", 4), ("last", None)])

    def test_available_hosts_keep_configured_order(self):
        # The first computer is not checked, so it stays even though the fake ssh rejects it.
        self.hostfile.write_text("localhost\nonline-b\noffline\nonline-a\n")
        self.assertEqual([host.name for host in available_hosts(self.hostfile, PROGRAM)],
                         ["localhost", "online-b", "online-a"])

    def test_host_without_program_is_not_available(self):
        self.hostfile.write_text("localhost\nonline-a\n")
        hosts = available_hosts(self.hostfile, self.directory / "missing")
        self.assertEqual([host.name for host in hosts], ["localhost"])

    def test_local_fallback_when_remote_computers_are_offline(self):
        hostfile = "localhost slots=1\noffline slots=4\n"
        self.hostfile.write_text(hostfile)
        source = self.directory / "input.ppm"
        source.write_bytes(make_ppm(INPUT_VALUES, HEIGHT))
        output = self.directory / "output.ppm"

        # A missing network interface would stop MPI if it were not removed for the local run.
        result = correct_contrast(source, output, processes=4, hostfile=self.hostfile,
                                  mpi_args=["--map-by", "node",
                                            "--mca", "oob_tcp_if_include", "missing0",
                                            "--mca", "btl_tcp_if_include", "missing0"])

        self.assertEqual(output.read_bytes(), make_ppm(EXPECTED_VALUES, HEIGHT))
        self.assertEqual(result["processes"], 4)
        self.assertEqual(len({rank["host"] for rank in result["ranks"]}), 1)
        self.assertEqual(self.hostfile.read_text(), hostfile)


if __name__ == "__main__":
    unittest.main()
