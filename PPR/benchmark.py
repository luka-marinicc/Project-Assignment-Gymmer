#!/usr/bin/env python3
"""Ponovljive meritve: MPI_Wtime in dejanski čas klica za 1, 2 in 4 procese."""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path
import statistics
import tempfile

import numpy as np
from PIL import Image, ImageOps

try:
    from .image_runner import correct_contrast, DEFAULT_BINARY
except ImportError:
    from image_runner import correct_contrast, DEFAULT_BINARY


def reference_pixels(path: Path, factor: float) -> bytes:
    # Neodvisen izračun v NumPy, z float32 kot v načrtu C++.
    with Image.open(path) as opened:
        values = np.asarray(ImageOps.exif_transpose(opened).convert("RGB"), dtype=np.float32)
    result = (values - np.float32(128)) * np.float32(factor) + np.float32(128)
    return np.clip(result, 0, 255).astype(np.uint8).tobytes()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", type=Path, default=Path("results/benchmark.csv"))
    parser.add_argument("--processes", type=int, nargs="+", default=[1, 2, 4])
    parser.add_argument("--repeats", type=int, default=5)
    parser.add_argument("--warmups", type=int, default=1)
    parser.add_argument("--hostfile", type=Path)
    parser.add_argument("--binary", type=Path, default=DEFAULT_BINARY)
    parser.add_argument("--mpiexec", default="mpirun")
    parser.add_argument("--mpi-arg", action="append", default=[])
    parser.add_argument("--factor", type=float, default=1.2)
    parser.add_argument("--timeout", type=float, default=120.0)
    args = parser.parse_args()
    if args.repeats < 1 or args.warmups < 0 or any(n < 1 for n in args.processes):
        parser.error("repeats/processes must be positive; warmups must be nonnegative")
    if args.output.resolve() == args.input.resolve():
        parser.error("CSV output must not overwrite the input image")
    try:
        expected = reference_pixels(args.input, args.factor)
        rows = []
        with tempfile.TemporaryDirectory(prefix="gymmer-benchmark-") as directory:
            corrected = Path(directory) / "corrected.png"
            for processes in args.processes:
                for iteration in range(-args.warmups, args.repeats):
                    result = correct_contrast(
                        args.input, corrected, processes=processes, hostfile=args.hostfile,
                        binary=args.binary, mpiexec=args.mpiexec, mpi_args=args.mpi_arg,
                        factor=args.factor, timeout=args.timeout,
                    )
                    with Image.open(corrected) as image:
                        if image.tobytes() != expected:
                            raise RuntimeError(f"Incorrect pixels for {processes} processes.")
                    if iteration < 0:
                        continue
                    hosts = sorted({rank["host"] for rank in result["ranks"]})
                    rows.append({
                        "processes": processes, "iteration": iteration + 1,
                        "width": result["width"], "height": result["height"],
                        "factor": result["factor"], "host_names": ";".join(hosts),
                        "host_name_count": len(hosts), "gather": result["gather"],
                        **result["timing"], **result["runner_timing"],
                        "pixel_match": True,
                    })
                    print(f"np={processes} run={iteration+1}: "
                          f"algorithm={result['timing']['algorithm_seconds']:.6f}s "
                          f"launcher={result['runner_timing']['launch_seconds']:.6f}s", flush=True)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("w", newline="", encoding="utf-8") as file:
            writer = csv.DictWriter(file, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        summary = []
        for processes in args.processes:
            subset = [row for row in rows if row["processes"] == processes]
            summary.append({
                "processes": processes, "runs": len(subset),
                "median_algorithm_seconds": statistics.median(row["algorithm_seconds"] for row in subset),
                "median_launch_seconds": statistics.median(row["launch_seconds"] for row in subset),
                "min_algorithm_seconds": min(row["algorithm_seconds"] for row in subset),
                "max_algorithm_seconds": max(row["algorithm_seconds"] for row in subset),
            })
        print(json.dumps({"csv": str(args.output.resolve()), "summary": summary}, indent=2))
        return 0
    except (OSError, ValueError, RuntimeError) as error:
        parser.exit(2, f"PPR benchmark: {error}\n")


if __name__ == "__main__":
    raise SystemExit(main())
