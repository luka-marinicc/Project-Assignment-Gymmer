"""Runs the MPI contrast program from Python."""

import argparse
import json
import re
import shlex
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import NamedTuple, Optional

DEFAULT_BINARY = Path(__file__).resolve().parent / "build" / "contrast_mpi"

# MCA settings that only matter when MPI connects several computers.
DISTRIBUTED_MCA = {"orte_launch_agent", "oob_tcp_if_include", "btl_tcp_if_include"}


class Host(NamedTuple):
    name: str
    slots: Optional[int]  # None if the hostfile does not set it
    line: str  # hostfile line without the comment


def read_hosts(hostfile):
    """Returns the hosts from an MPI hostfile in their configured order."""
    hosts = []
    for line in Path(hostfile).read_text().splitlines():
        line = line.split("#", 1)[0].strip()
        if line:
            slots = re.search(r"\sslots\s*=\s*(\d+)", line)
            hosts.append(Host(line.split()[0], int(slots[1]) if slots else None, line))
    return hosts


def remote_host_available(name, binary, connect_timeout=3, time_limit=5):
    """Checks through SSH that the computer responds and has the MPI program."""
    path = shlex.quote(str(Path(binary).absolute()))
    command = ["ssh", "-o", "BatchMode=yes", "-o", f"ConnectTimeout={connect_timeout}",
               "-o", "ConnectionAttempts=1", "--", name, f"test -f {path} && test -x {path}"]
    try:
        # ConnectTimeout does not limit the remote command, so the whole call is limited too.
        completed = subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                   stderr=subprocess.DEVNULL, timeout=time_limit)
    except (OSError, subprocess.TimeoutExpired):
        return False
    return completed.returncode == 0


def available_hosts(hostfile, binary=DEFAULT_BINARY, connect_timeout=3, time_limit=5):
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
            lambda host: remote_host_available(host.name, binary, connect_timeout, time_limit),
            remote))
    return [local] + [host for host, ok in zip(remote, available) if ok]


def without_distributed_options(mpi_args):
    """Removes the options for several computers, which can stop a local run.

    For example, MPI does not start if the selected network interface is missing.
    """
    result = []
    args = list(mpi_args)
    while args:
        if args[0] == "--mca" and args[1:2] and args[1] in DISTRIBUTED_MCA:
            del args[:3]
        elif args[0] in ("--map-by", "--rank-by") and args[1:2] == ["node"]:
            del args[:2]
        else:
            result.append(args.pop(0))
    return result


def correct_contrast(source, output, processes=4, timeout=20,
                     binary=DEFAULT_BINARY, hostfile=None, mpi_args=None):
    """Corrects the PPM image source into output and returns the metadata printed by the program.

    With a hostfile only its available computers are used. If that is only this computer, MPI
    runs locally. The timeout includes checking the computers.
    runner_timing.launch_seconds is the duration of the whole mpirun call, including MPI startup.
    """
    if not Path(binary).is_file():
        raise FileNotFoundError(f"MPI program not found: {binary}")

    deadline = time.perf_counter() + timeout
    mpi_args = list(mpi_args or [])
    program = [str(binary), str(source), str(output)]

    with tempfile.TemporaryDirectory(prefix="gymmer-ppr-") as directory:
        if hostfile:
            # At most half of the time, so offline computers leave enough for the execution.
            hosts = available_hosts(hostfile, binary, time_limit=min(5, timeout / 2))
            # The process count stays the same even if fewer computers have too few slots.
            if len(hosts) > 1:
                available = Path(directory) / "hosts"
                available.write_text("".join(f"{host.line}\n" for host in hosts))
                mpi_args = ["--hostfile", str(available), "--map-by", "node",
                            "--oversubscribe", *mpi_args]
            else:
                mpi_args = ["--oversubscribe", *without_distributed_options(mpi_args)]
        command = ["mpirun", "-np", str(processes), *mpi_args, *program]

        start = time.perf_counter()
        try:
            completed = subprocess.run(command, capture_output=True, text=True,
                                       timeout=max(0, deadline - start))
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
    # OSError includes FileNotFoundError and TimeoutError, ValueError an empty hostfile.
    except (OSError, RuntimeError, ValueError) as error:
        sys.exit(f"Error: {error}")
    print(json.dumps(result))


if __name__ == "__main__":
    main()
