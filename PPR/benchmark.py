"""Measures the MPI contrast correction with 1, 2 and 4 processes on the same image."""

import argparse
import hashlib
import random
import sys
import tempfile
from pathlib import Path
from statistics import median

from image_runner import DEFAULT_BINARY, correct_contrast

PROCESS_COUNTS = (1, 2, 4)


def write_random_image(path, width, height):
    """Writes the same random PPM image on every run."""
    pixels = random.Random(1).randbytes(width * height * 3)
    path.write_bytes(f"P6\n{width} {height}\n255\n".encode() + pixels)


def measure(source, output, repeats, **options):
    """Returns the runner results for each process count and checks that all outputs are identical."""
    results = {processes: [] for processes in PROCESS_COUNTS}
    expected = None
    # Process counts alternate, so a temporary load on the computer does not affect only one.
    for _ in range(repeats):
        for processes in PROCESS_COUNTS:
            results[processes].append(correct_contrast(source, output, processes, **options))
            digest = hashlib.sha256(output.read_bytes()).hexdigest()
            expected = expected or digest
            if digest != expected:
                raise RuntimeError(f"Output with {processes} processes is different")
    return results


def print_report(results):
    first = results[1][0]
    print(f"Image: {first['width']} x {first['height']}, median of {len(results[1])} runs\n")
    print(f"{'Processes':>9} {'Algorithm [ms]':>15} {'Speedup':>8} "
          f"{'MPI launch [ms]':>16} {'Speedup':>8}  Computers")
    base = None
    for processes, runs in results.items():
        times = (median(run["timing"]["algorithm_seconds"] for run in runs),
                 median(run["runner_timing"]["launch_seconds"] for run in runs))
        base = base or times
        hosts = sorted({rank["host"] for run in runs for rank in run["ranks"]})
        print(f"{processes:>9} {times[0] * 1000:>15.1f} {base[0] / times[0]:>8.2f} "
              f"{times[1] * 1000:>16.1f} {base[1] / times[1]:>8.2f}  {', '.join(hosts)}")
    print("\nOutput is identical for all process counts.")


def positive_int(text):
    value = int(text)
    if value < 1:
        raise argparse.ArgumentTypeError("must be at least 1")
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, help="PPM image, default: generated image")
    parser.add_argument("--width", type=positive_int, default=4096,
                        help="of the generated image, default: %(default)s")
    parser.add_argument("--height", type=positive_int, default=3072,
                        help="of the generated image, default: %(default)s")
    parser.add_argument("--repeats", type=positive_int, default=5, help="default: %(default)s")
    parser.add_argument("--timeout", type=float, default=20,
                        help="seconds for one run, default: %(default)s")
    parser.add_argument("--binary", type=Path, default=DEFAULT_BINARY, help="default: %(default)s")
    parser.add_argument("--hostfile", type=Path, help="default: only this computer")
    parser.add_argument("--mpi-arg", action="append", default=[], metavar="ARG",
                        help="one mpirun argument, repeatable; use --mpi-arg=--name for dashes")
    args = parser.parse_args()

    # With a hostfile the runner adds this option itself.
    mpi_args = args.mpi_arg if args.hostfile else ["--oversubscribe", *args.mpi_arg]
    try:
        with tempfile.TemporaryDirectory(prefix="gymmer-benchmark-") as directory:
            source = args.input
            if source is None:
                source = Path(directory) / "input.ppm"
                write_random_image(source, args.width, args.height)
            results = measure(source, Path(directory) / "output.ppm", args.repeats,
                              timeout=args.timeout, binary=args.binary, hostfile=args.hostfile,
                              mpi_args=mpi_args)
    except (OSError, RuntimeError, ValueError) as error:
        sys.exit(f"Error: {error}")
    print_report(results)


if __name__ == "__main__":
    main()
