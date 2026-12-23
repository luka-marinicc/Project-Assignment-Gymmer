#!/usr/bin/env python3
"""JPEG/PNG -> RGB PPM -> C++/MPI -> PNG. Primerno tudi za klic iz ORV."""
from __future__ import annotations

import argparse
import json
import math
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from typing import Sequence

from PIL import Image, ImageOps

DEFAULT_BINARY = Path(__file__).resolve().parent / "build" / "contrast_mpi"


def _launch(command: Sequence[str], timeout: float) -> subprocess.CompletedProcess:
    """Lastno procesno skupino zaključimo tudi ob prekoračitvi časa."""
    process = subprocess.Popen(
        list(command), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        text=True, encoding="utf-8", errors="replace", start_new_session=True,
    )
    try:
        stdout, stderr = process.communicate(timeout=timeout)
    except BaseException as error:
        # Tudi Ctrl+C pri CLI ne sme pustiti lokalnih MPI otrok.
        try:
            os.killpg(process.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        try:
            process.communicate(timeout=3)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            try:
                process.communicate(timeout=3)
            except subprocess.TimeoutExpired:
                # Potomci zunaj skupine ne smejo držati HTTP opravila v čakanju.
                process.stdout.close()
                process.stderr.close()
                process.wait(timeout=3)
        if isinstance(error, subprocess.TimeoutExpired):
            raise TimeoutError(f"MPI processing exceeded {timeout:g} seconds.") from error
        raise
    return subprocess.CompletedProcess(list(command), process.returncode, stdout, stderr)


def _atomic_image_save(image: Image.Image, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    kind = "PNG" if destination.suffix.lower() == ".png" else "PPM"
    handle = tempfile.NamedTemporaryFile(
        prefix=f".{destination.name}.", suffix=".tmp", dir=destination.parent, delete=False,
    )
    temporary = Path(handle.name)
    try:
        with handle:
            image.save(handle, format=kind)
        os.replace(temporary, destination)
    finally:
        temporary.unlink(missing_ok=True)


def correct_contrast(
    input_path: str | Path,
    output_path: str | Path,
    *,
    processes: int = 1,
    hostfile: str | Path | None = None,
    binary: str | Path = DEFAULT_BINARY,
    mpiexec: str = "mpirun",
    mpi_args: Sequence[str] = (),
    factor: float = 1.2,
    timeout: float = 120.0,
) -> dict:
    """Vrne meritve; popravljeno sliko atomarno shrani v PNG ali PPM.

    Vhod pretvori v 8-bitni RGB in popravi orientacijo EXIF. Alpha kanal
    pri RGBA vhodu se opusti. Vhodnih pikslov ne spreminja Python.
    MPI binarna datoteka mora obstajati na isti absolutni poti na vozliščih.
    """
    wall_start = time.perf_counter()
    if os.name != "posix":
        raise ValueError("Run this MPI component in Linux/WSL, not native Windows.")
    if not isinstance(processes, int) or isinstance(processes, bool) or processes < 1:
        raise ValueError("processes must be a positive integer.")
    if not math.isfinite(factor) or factor < 0:
        raise ValueError("factor must be finite and nonnegative.")
    if not math.isfinite(timeout) or timeout <= 0:
        raise ValueError("timeout must be finite and positive.")
    source = Path(input_path).resolve(strict=True)
    destination = Path(output_path).resolve()
    executable = Path(binary).resolve(strict=True)
    if source == destination:
        raise ValueError("Input and output must be different files.")
    if destination.suffix.lower() not in {".png", ".ppm"}:
        raise ValueError("Output must be lossless .png or .ppm.")
    if not executable.is_file() or not os.access(executable, os.X_OK):
        raise ValueError(f"MPI binary is not executable: {executable}")
    launcher = shutil.which(mpiexec)
    if launcher is None:
        raise FileNotFoundError(f"MPI launcher not found: {mpiexec}")
    selected_hosts = Path(hostfile).resolve(strict=True) if hostfile else None

    with tempfile.TemporaryDirectory(prefix="gymmer-ppr-") as temporary:
        temporary = Path(temporary)
        ppm_input = temporary / "input.ppm"
        ppm_output = temporary / "output.ppm"
        decode_start = time.perf_counter()
        with Image.open(source) as opened:
            rgb = ImageOps.exif_transpose(opened).convert("RGB")
            width, height = rgb.size
            if width * height * 3 > 2_147_483_647:
                raise ValueError("RGB image exceeds the MPI int-count limit.")
            rgb.save(ppm_input, format="PPM")
        decode_seconds = time.perf_counter() - decode_start

        command = [launcher, *map(str, mpi_args), "-np", str(processes)]
        if selected_hosts:
            command.extend(["--hostfile", str(selected_hosts)])
        # Ta mapa obstaja tudi na oddaljenih vozliščih, če je nameščen program.
        command.extend([
            "--wdir", str(executable.parent), str(executable),
            "--input", str(ppm_input), "--output", str(ppm_output),
            "--factor", str(factor),
        ])
        launch_start = time.perf_counter()
        completed = _launch(command, timeout)
        launch_seconds = time.perf_counter() - launch_start
        if completed.returncode != 0:
            message = completed.stderr.strip() or completed.stdout.strip()
            raise RuntimeError(f"MPI exited with code {completed.returncode}: {message[-6000:]}")
        try:
            metrics = json.loads(completed.stdout)
        except json.JSONDecodeError as error:
            raise RuntimeError("MPI stdout did not contain one valid JSON result.") from error
        if (metrics.get("status") != "ok" or metrics.get("protocol_version") != 1
                or metrics.get("width") != width or metrics.get("height") != height
                or metrics.get("processes") != processes or metrics.get("channels") != 3):
            raise RuntimeError("MPI result metadata does not match the requested image/job.")
        encode_start = time.perf_counter()
        with Image.open(ppm_output) as processed:
            processed.load()
            if processed.mode != "RGB" or processed.size != (width, height):
                raise RuntimeError("MPI output has the wrong image dimensions or color mode.")
            _atomic_image_save(processed, destination)
        encode_seconds = time.perf_counter() - encode_start

    metrics["input"] = str(source)
    metrics["output"] = str(destination)
    metrics["runner_timing"] = {
        "decode_seconds": decode_seconds,
        "launch_seconds": launch_seconds,
        "encode_seconds": encode_seconds,
        "wall_seconds": time.perf_counter() - wall_start,
    }
    if completed.stderr.strip():
        metrics["launcher_stderr"] = completed.stderr.strip()
    return metrics


def parser() -> argparse.ArgumentParser:
    result = argparse.ArgumentParser(description=__doc__)
    result.add_argument("--input", required=True, type=Path)
    result.add_argument("--output", required=True, type=Path)
    result.add_argument("--processes", type=int, default=1)
    result.add_argument("--hostfile", type=Path)
    result.add_argument("--binary", type=Path, default=DEFAULT_BINARY)
    result.add_argument("--mpiexec", default="mpirun")
    result.add_argument("--mpi-arg", action="append", default=[],
                        help="One launcher argument; repeat, e.g. --mpi-arg=--oversubscribe")
    result.add_argument("--factor", type=float, default=1.2)
    result.add_argument("--timeout", type=float, default=120.0)
    result.add_argument("--metadata", type=Path, help="Also write JSON metadata to this file.")
    return result


def main() -> int:
    arguments = parser().parse_args()
    try:
        if arguments.metadata and arguments.metadata.resolve() in {
            arguments.input.resolve(), arguments.output.resolve(),
        }:
            raise ValueError("Metadata must not overwrite the input or output image.")
        metrics = correct_contrast(
            arguments.input, arguments.output, processes=arguments.processes,
            hostfile=arguments.hostfile, binary=arguments.binary, mpiexec=arguments.mpiexec,
            mpi_args=arguments.mpi_arg, factor=arguments.factor, timeout=arguments.timeout,
        )
        serialized = json.dumps(metrics, ensure_ascii=False, indent=2)
        if arguments.metadata:
            arguments.metadata.parent.mkdir(parents=True, exist_ok=True)
            arguments.metadata.write_text(serialized + "\n", encoding="utf-8")
        print(serialized)
        return 0
    except (OSError, ValueError, RuntimeError) as error:
        print(f"PPR: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
