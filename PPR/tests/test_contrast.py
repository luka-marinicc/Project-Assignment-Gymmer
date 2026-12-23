"""Dejanski MPI zagoni in neodvisna primerjava vsake RGB vrednosti."""
from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest

import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from image_runner import correct_contrast, DEFAULT_BINARY

MPIEXEC = os.environ.get("PPR_TEST_MPIEXEC", "mpirun")
MPI_ARGS = json.loads(os.environ.get("PPR_TEST_MPI_ARGS", '["--oversubscribe"]'))


def reference(path: Path, factor: float = 1.2) -> tuple[tuple[int, int], bytes]:
    with Image.open(path) as image:
        normalized = ImageOps.exif_transpose(image).convert("RGB")
        shape = normalized.size
        values = np.asarray(normalized, dtype=np.float32)
    values = (values - np.float32(128)) * np.float32(factor) + np.float32(128)
    return shape, np.clip(values, 0, 255).astype(np.uint8).tobytes()


class ContrastMPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not DEFAULT_BINARY.is_file():
            raise RuntimeError("Najprej izvedi make -C PPR.")
        cls.directory = tempfile.TemporaryDirectory(prefix="gymmer-ppr-tests-")
        cls.work = Path(cls.directory.name)

    @classmethod
    def tearDownClass(cls):
        cls.directory.cleanup()

    def source(self, name="input.png", size=(13, 7), mode="RGB"):
        channels = {"RGB": 3, "RGBA": 4, "L": 1}[mode]
        values = (np.arange(size[0] * size[1] * channels, dtype=np.uint32) * 37 + 13) % 256
        image = Image.frombytes(mode, size, values.astype(np.uint8).tobytes())
        path = self.work / name
        image.save(path)
        return path

    def processed(self, source, processes, factor=1.2):
        output = self.work / f"output-{source.stem}-{processes}-{factor}.png"
        metrics = correct_contrast(
            source, output, processes=processes, factor=factor,
            mpiexec=MPIEXEC, mpi_args=MPI_ARGS, timeout=30,
        )
        expected_size, expected_bytes = reference(source, factor)
        with Image.open(output) as image:
            self.assertEqual(image.mode, "RGB")
            self.assertEqual(image.size, expected_size)
            self.assertEqual(image.tobytes(), expected_bytes)
        ranks = metrics["ranks"]
        self.assertEqual(len(ranks), processes)
        self.assertEqual(sum(r["rows"] for r in ranks), expected_size[1])
        self.assertEqual(sum(r["bytes"] for r in ranks), expected_size[0] * expected_size[1] * 3)
        first_row = 0
        for i, rank in enumerate(ranks):
            self.assertEqual(rank["rank"], i)
            self.assertEqual(rank["first_row"], first_row)
            self.assertTrue(rank["host"])
            self.assertGreaterEqual(rank["compute_seconds"], 0)
            first_row += rank["rows"]
        for value in metrics["timing"].values():
            self.assertGreaterEqual(value, 0)
        self.assertEqual(metrics["broadcast"], "MPI_Bcast")
        self.assertAlmostEqual(metrics["factor"], factor, places=5)
        return metrics

    def core(self, path, output=None, extra=(), processes=4):
        command = [MPIEXEC, *MPI_ARGS, "-np", str(processes), str(DEFAULT_BINARY),
                   "--input", str(path), "--output", str(output or self.work / "core.ppm"), *extra]
        return subprocess.run(command, capture_output=True, text=True, timeout=30)

    def test_01_planned_1024_768_with_1_2_4_processes(self):
        source = self.source(size=(1024, 768))
        for count in (1, 2, 4):
            with self.subTest(processes=count):
                result = self.processed(source, count)
                self.assertEqual(result["gather"], "MPI_Gather")
                self.assertTrue(all(r["rows"] == 768 // count for r in result["ranks"]))

    def test_02_odd_height_preserves_all_rows(self):
        source = self.source("odd.png", (17, 7))
        for count in (2, 4):
            with self.subTest(processes=count):
                self.assertEqual(self.processed(source, count)["gather"], "MPI_Gatherv")

    def test_03_more_processes_than_rows(self):
        result = self.processed(self.source("short.png", (7, 2)), 4)
        self.assertEqual([r["rows"] for r in result["ranks"]], [1, 1, 0, 0])

    def test_04_one_pixel_with_four_processes(self):
        self.processed(self.source("one.png", (1, 1)), 4)

    def test_05_all_channel_values_and_saturation(self):
        path = self.work / "all-values.png"
        values = np.arange(256, dtype=np.uint8)
        Image.frombytes("RGB", (256, 1), np.repeat(values, 3).tobytes()).save(path)
        self.processed(path, 2)

    def test_06_factor_one_is_identity(self):
        self.processed(self.source("identity.png", (20, 6)), 2, 1.0)

    def test_07_factor_zero_produces_pivot(self):
        self.processed(self.source("pivot.png", (9, 6)), 2, 0.0)

    def test_08_grayscale_input_becomes_rgb(self):
        self.processed(self.source("gray.png", (8, 6), "L"), 2)

    def test_09_rgba_input_has_documented_rgb_conversion(self):
        self.processed(self.source("rgba.png", (8, 6), "RGBA"), 2)

    def test_10_phone_jpeg_exif_orientation(self):
        source = self.work / "phone.jpg"
        image = Image.new("RGB", (9, 4), (90, 150, 210))
        exif = image.getexif()
        exif[274] = 6
        image.save(source, exif=exif)
        result = self.processed(source, 2)
        self.assertEqual((result["width"], result["height"]), (4, 9))

    def test_11_binary_whitespace_and_hash_pixels(self):
        payload = bytes([10, 13, 32, 35, 0, 255])
        for header in (b"P6\n# comment\n1 2\n255\n", b"P6\r\n1 2\r\n255\r\n", b"P6\n1 2\n255\r"):
            with self.subTest(header=header):
                source = self.work / "binary.ppm"
                source.write_bytes(header + payload)
                output = self.work / "binary-result.ppm"
                result = self.core(source, output, processes=2)
                self.assertEqual(result.returncode, 0, result.stderr)
                expected = np.clip((np.frombuffer(payload, dtype=np.uint8).astype(np.float32)
                                    - np.float32(128)) * np.float32(1.2)
                                   + np.float32(128), 0, 255).astype(np.uint8).tobytes()
                self.assertEqual(output.read_bytes(), b"P6\n1 2\n255\n" + expected)

    def test_12_root_missing_input_finishes_all_ranks(self):
        result = self.core(self.work / "does-not-exist.ppm")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Cannot open input", result.stderr)

    def test_13_truncated_input_finishes_all_ranks(self):
        source = self.work / "truncated.ppm"
        source.write_bytes(b"P6\n20 20\n255\n\x00\x01")
        result = self.core(source)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("raster length", result.stderr)

    def test_14_huge_dimensions_rejected_before_allocation(self):
        source = self.work / "huge.ppm"
        source.write_bytes(b"P6\n2147483647 2147483647\n255\n")
        result = self.core(source)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("int-count limit", result.stderr)

    def test_15_invalid_factor_is_rejected(self):
        source = self.source("factor.ppm")
        for factor in ("nan", "inf", "-1"):
            with self.subTest(factor=factor):
                result = self.core(source, extra=("--factor", factor), processes=2)
                self.assertNotEqual(result.returncode, 0)

    def test_16_write_failure_finishes_all_ranks(self):
        source = self.source("write-error.ppm")
        result = self.core(source, self.work / "absent-parent" / "output.ppm")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Cannot open output", result.stderr)

    def test_17_original_input_cannot_be_overwritten(self):
        source = self.source("preserve.ppm")
        before = source.read_bytes()
        result = self.core(source, source)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(source.read_bytes(), before)

    def test_18_runner_validates_parameters_and_preserves_input(self):
        source = self.source("params.png")
        before = source.read_bytes()
        for arguments in ({"processes": 0}, {"factor": float("nan")}, {"timeout": 0}):
            with self.subTest(arguments=arguments), self.assertRaises(ValueError):
                correct_contrast(source, self.work / "bad.png", **arguments)
        with self.assertRaises(ValueError):
            correct_contrast(source, source)
        self.assertEqual(source.read_bytes(), before)

    def test_19_filename_with_spaces_and_unicode(self):
        self.processed(self.source("kosilo četrtek 1.png", (8, 6)), 2)

    def test_20_cli_metadata_contract(self):
        source = self.source("cli.png", (8, 6))
        output = self.work / "cli-result.png"
        metadata = self.work / "cli.json"
        command = [sys.executable, str(ROOT / "image_runner.py"), "--input", str(source),
                   "--output", str(output), "--processes", "2", "--mpiexec", MPIEXEC,
                   "--metadata", str(metadata)]
        command.extend(f"--mpi-arg={arg}" for arg in MPI_ARGS)
        result = subprocess.run(command, capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout), json.loads(metadata.read_text()))
        self.assertEqual(json.loads(result.stdout)["processes"], 2)

    def test_21_runner_timeout_stops_local_job(self):
        source = self.source("timeout.png", (8, 6))
        started = time.monotonic()
        with self.assertRaises(TimeoutError):
            correct_contrast(source, self.work / "timeout-result.png", processes=2,
                             mpiexec=MPIEXEC, mpi_args=MPI_ARGS, timeout=0.000001)
        self.assertLess(time.monotonic() - started, 10)


if __name__ == "__main__":
    unittest.main()
