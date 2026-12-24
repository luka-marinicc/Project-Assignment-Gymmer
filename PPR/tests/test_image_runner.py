"""Tests for the Python MPI runner.

Run from the PPR directory: python3 -m unittest discover -s tests -v
"""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from test_contrast_mpi import EXPECTED_VALUES, INPUT_VALUES, PPR_DIR, WIDTH, make_ppm

sys.path.insert(0, str(PPR_DIR))
from image_runner import correct_contrast, parser

HEIGHT = 5  # does not divide by 4, so the ranks get different numbers of rows
LOCAL_ARGS = ["--oversubscribe"]  # also works on computers with fewer than four cores


class ImageRunnerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        subprocess.run(["make"], cwd=PPR_DIR, check=True, capture_output=True)

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.directory = Path(directory.name)
        self.source = self.directory / "input.ppm"
        self.source.write_bytes(make_ppm(INPUT_VALUES, HEIGHT))
        self.output = self.directory / "output.ppm"

    def test_four_processes_return_image_and_metadata(self):
        result = correct_contrast(self.source, self.output, processes=4, mpi_args=LOCAL_ARGS)

        self.assertEqual(self.output.read_bytes(), make_ppm(EXPECTED_VALUES, HEIGHT))
        self.assertEqual((result["width"], result["height"]), (WIDTH, HEIGHT))
        self.assertEqual(result["processes"], 4)
        self.assertEqual(result["gather"], "MPI_Gatherv")
        self.assertEqual([(rank["rank"], rank["first_row"], rank["rows"]) for rank in result["ranks"]],
                         [(0, 0, 2), (1, 2, 1), (2, 3, 1), (3, 4, 1)])
        self.assertTrue(all(rank["host"] for rank in result["ranks"]))
        self.assertGreater(result["timing"]["algorithm_seconds"], 0)
        # The whole mpirun call includes the algorithm.
        self.assertGreater(result["runner_timing"]["launch_seconds"],
                           result["timing"]["algorithm_seconds"])

    def test_missing_executable(self):
        with self.assertRaisesRegex(FileNotFoundError, "MPI program not found"):
            correct_contrast(self.source, self.output, binary=self.directory / "missing")

    def test_failed_execution_includes_program_error(self):
        with self.assertRaisesRegex(RuntimeError, "cannot open input file"):
            correct_contrast(self.directory / "missing.ppm", self.output, mpi_args=LOCAL_ARGS)

    def test_timeout(self):
        # Nobody writes to the pipe, so the real program waits for its input forever.
        pipe = self.directory / "pipe.ppm"
        os.mkfifo(pipe)
        with self.assertRaises(TimeoutError):
            correct_contrast(pipe, self.output, timeout=1, mpi_args=LOCAL_ARGS)

    def test_parser_keeps_order_of_mpi_arguments(self):
        args = parser().parse_args(["--input", "in.ppm", "--output", "out.ppm",
                                    "--mpi-arg=--mca", "--mpi-arg=pml", "--mpi-arg", "ob1"])
        self.assertEqual(args.mpi_arg, ["--mca", "pml", "ob1"])

    def test_cli_prints_json(self):
        completed = subprocess.run(
            [sys.executable, str(PPR_DIR / "image_runner.py"), "--input", str(self.source),
             "--output", str(self.output), "--processes", "2", "--mpi-arg=--oversubscribe"],
            capture_output=True, text=True, timeout=30,
        )
        self.assertEqual(completed.returncode, 0, completed.stderr)
        result = json.loads(completed.stdout)
        self.assertEqual(result["processes"], 2)
        self.assertIn("launch_seconds", result["runner_timing"])
        self.assertTrue(self.output.is_file())


if __name__ == "__main__":
    unittest.main()
