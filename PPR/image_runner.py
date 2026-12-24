"""Runs the MPI contrast program from Python."""

import argparse
import json
import re
import shlex
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import NamedTuple, Optional

DEFAULT_BINARY = Path(__file__).resolve().parent / "build" / "contrast_mpi"


class Host(NamedTuple):
    name: str
    slots: Optional[int]  # None if the hostfile does not set it


def read_hosts(hostfile):
    """Returns the hosts from an MPI hostfile in their configured order."""
    hosts = []
    for line in Path(hostfile).read_text().splitlines():
        line = line.split("#", 1)[0].strip()
        if line:
            slots = re.search(r"\sslots\s*=\s*(\d+)", line)
            hosts.append(Host(line.split()[0], int(slots[1]) if slots else None))
    return hosts


def remote_host_available(name, binary, connect_timeout=3):
    """Checks through SSH that the computer responds and has the MPI program."""
    path = shlex.quote(str(Path(binary).absolute()))
    command = ["ssh", "-o", "BatchMode=yes", "-o", f"ConnectTimeout={connect_timeout}",
               "-o", "ConnectionAttempts=1", "--", name, f"test -f {path} && test -x {path}"]
    try:
        # ConnectTimeout does not limit the remote command, so the whole call is limited too.
        completed = subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                   stderr=subprocess.DEVNULL, timeout=connect_timeout + 2)
    except (OSError, subprocess.TimeoutExpired):
        return False
    return completed.returncode == 0


def available_hosts(hostfile, binary=DEFAULT_BINARY, connect_timeout=3):
    """Returns the available hosts from the hostfile in their configured order.

    The first host is this computer, so it is always included and never checked.
    """
    hosts = read_hosts(hostfile)
    if not hosts:
        raise ValueError(f"No hosts in hostfile: {hostfile}")
    local, *remote = hosts
    # Parallel checks: several offline computers take as long as one.
    with ThreadPoolExecutor(max_workers=max(1, len(remote))) as pool:
        available = list(pool.map(
            lambda host: remote_host_available(host.name, binary, connect_timeout), remote))
    return [local] + [host for host, ok in zip(remote, available) if ok]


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
