"""Functional tests for the MPI contrast program.

Run from the PPR directory: python3 -m unittest discover -s tests -v
"""

import subprocess
import tempfile
import unittest
from pathlib import Path

PPR_DIR = Path(__file__).resolve().parent.parent
PROGRAM = PPR_DIR / "build" / "contrast_mpi"
PROCESS_COUNTS = (1, 2, 4)
TIMEOUT_SECONDS = 30

# Worked out by hand from (value - 128) * 1.2 + 128, limited to 0-255, fraction dropped.
INPUT_VALUES = [0, 21, 22, 50, 64, 100, 128, 129, 200, 232, 234, 255]
EXPECTED_VALUES = [0, 0, 0, 34, 51, 94, 128, 129, 214, 252, 255, 255]
WIDTH = len(INPUT_VALUES) // 3


def make_ppm(values, height):
    """Builds a PPM whose rows are the values shifted by one per row, so all rows differ."""
    rows = [bytes(values[row:] + values[:row]) for row in range(height)]
    return f"P6\n{WIDTH} {height}\n255\n".encode() + b"".join(rows)


def run_program(processes, input_path, output_path):
    return subprocess.run(
        ["mpirun", "--oversubscribe", "-np", str(processes),
         str(PROGRAM), str(input_path), str(output_path)],
        capture_output=True, text=True, timeout=TIMEOUT_SECONDS,
    )


class ContrastMpiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        subprocess.run(["make"], cwd=PPR_DIR, check=True, capture_output=True)

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.directory = Path(directory.name)

    def check_image(self, height):
        """Every process count must give exactly the expected file, so the results are identical."""
        input_path = self.directory / "input.ppm"
        input_path.write_bytes(make_ppm(INPUT_VALUES, height))
        expected = make_ppm(EXPECTED_VALUES, height)

        for processes in PROCESS_COUNTS:
            with self.subTest(height=height, processes=processes):
                output_path = self.directory / f"output_{processes}.ppm"
                result = run_program(processes, input_path, output_path)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(output_path.read_bytes(), expected)

    def test_equal_row_partitions(self):
        self.check_image(height=4)

    def test_uneven_row_partitions(self):
        self.check_image(height=5)

    def test_fewer_rows_than_processes(self):
        self.check_image(height=3)

    def test_missing_input_returns_error(self):
        output_path = self.directory / "output.ppm"
        for processes in PROCESS_COUNTS:
            with self.subTest(processes=processes):
                # A hang raises subprocess.TimeoutExpired and fails the test.
                result = run_program(processes, self.directory / "missing.ppm", output_path)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("cannot open input file", result.stderr)
                self.assertFalse(output_path.exists())


if __name__ == "__main__":
    unittest.main()
