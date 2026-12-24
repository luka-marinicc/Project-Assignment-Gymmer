"""Runs the MPI contrast program from Python."""

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

DEFAULT_BINARY = Path(__file__).resolve().parent / "build" / "contrast_mpi"


def correct_contrast(source, output, processes=4, timeout=20,
                     binary=DEFAULT_BINARY, hostfile=None, mpi_args=None):
    """Corrects the PPM image source into output and returns the metadata printed by the program.

    runner_timing.launch_seconds is the duration of the whole mpirun call, including MPI startup.
    """
    if not Path(binary).is_file():
        raise FileNotFoundError(f"MPI program not found: {binary}")

    command = ["mpirun", "-np", str(processes)]
    if hostfile:
        command += ["--hostfile", str(hostfile)]
    command += [*(mpi_args or []), str(binary), str(source), str(output)]

    start = time.perf_counter()
    try:
        completed = subprocess.run(command, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired as error:
        raise TimeoutError(f"MPI did not finish within {timeout} s") from error
    launch_seconds = time.perf_counter() - start

    if completed.returncode != 0:
        raise RuntimeError(f"MPI exited with code {completed.returncode}: {completed.stderr.strip()}")
    try:
        result = json.loads(completed.stdout)
    except json.JSONDecodeError as error:
        raise RuntimeError(f"MPI program returned invalid JSON: {completed.stdout!r}") from error

    result["runner_timing"] = {"launch_seconds": launch_seconds}
    return result


def parser():
    result = argparse.ArgumentParser(description="Correct the contrast of a PPM image with MPI.")
    result.add_argument("--input", type=Path, required=True, help="input PPM image")
    result.add_argument("--output", type=Path, required=True, help="output PPM image")
    result.add_argument("--processes", type=int, default=4, help="default: %(default)s")
    result.add_argument("--timeout", type=float, default=20, help="seconds, default: %(default)s")
    result.add_argument("--binary", type=Path, default=DEFAULT_BINARY, help="default: %(default)s")
    result.add_argument("--hostfile", type=Path)
    result.add_argument("--mpi-arg", action="append", metavar="ARG",
                        help="one mpirun argument, repeatable; use --mpi-arg=--name for dashes")
    return result


def main():
    args = parser().parse_args()
    try:
        result = correct_contrast(args.input, args.output, args.processes, args.timeout,
                                  args.binary, args.hostfile, args.mpi_arg)
    except (OSError, RuntimeError) as error:  # OSError includes FileNotFoundError and TimeoutError
        sys.exit(f"Error: {error}")
    print(json.dumps(result))


if __name__ == "__main__":
    main()
