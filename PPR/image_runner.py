"""Runs the MPI contrast program from Python."""

import json
import subprocess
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
