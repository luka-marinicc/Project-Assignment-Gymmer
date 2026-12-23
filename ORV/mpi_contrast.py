"""Popravek kontrasta s programom MPI iz mape PPR, pred prepoznavanjem hrane."""
import os
import sys
import tempfile
import threading
import time
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image, ImageOps

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.append(str(PROJECT_ROOT))

MAX_WIDTH = 1024  # ista meja kot v process.py

# Naenkrat teče en zagon MPI, da si zahtevki ne jemljejo istih računalnikov.
mpi_lock = threading.Lock()


class InvalidImageError(ValueError):
    """Naložene datoteke ni mogoče prebrati kot sliko."""


def load_rgb(image_file):
    """Prebere sliko, popravi EXIF rotacijo in jo pomanjša, da se po omrežju pošlje manj podatkov."""
    try:
        with Image.open(image_file) as opened:
            image = ImageOps.exif_transpose(opened).convert("RGB")
    except Exception as error:
        raise InvalidImageError("Image could not be loaded.") from error

    if image.width > MAX_WIDTH:
        height = max(1, int(image.height * MAX_WIDTH / image.width))
        image = image.resize((MAX_WIDTH, height), Image.Resampling.BOX)

    return image


def runner_options():
    """
    Nastavitve zagona MPI iz okolja strežnika (nikoli iz zahtevka).
    Imena spremenljivk in argumenti za več računalnikov so isti kot
    v PPR/scripts/run_distributed.sh.
    """
    options = {
        "processes": int(os.environ.get("PPR_PROCESSES", "4")),
        "timeout": float(os.environ.get("PPR_TIMEOUT", "20")),
    }
    hostfile = os.environ.get("PPR_HOSTFILE")
    binary = os.environ.get("PPR_BINARY")
    hwloc_no_gl = os.environ.get("PPR_HWLOC_NO_GL") == "1"

    if hwloc_no_gl:
        os.environ["HWLOC_COMPONENTS"] = "-gl"

    if not hostfile:
        # Samo ta računalnik; dovolimo več procesov, kot ima jeder.
        options["mpi_args"] = ["--oversubscribe"]
        if binary:
            options["binary"] = binary
        return options

    binary = binary or str(Path.home() / ".local/lib/gymmer-ppr/contrast_mpi")
    mpi_args = [
        "--map-by", "node", "--rank-by", "node", "--bind-to", "none", "--stdin", "none",
        "--mca", "pml", "ob1", "--mca", "btl", "self,vader,tcp",
    ]
    if hwloc_no_gl:
        agent = os.environ.get("PPR_LAUNCH_AGENT") or str(Path(binary).parent / "orted_no_gl.sh")
        mpi_args += ["-x", "HWLOC_COMPONENTS", "--mca", "orte_launch_agent", agent]
    interface = os.environ.get("PPR_INTERFACE", "tailscale0")
    if interface:
        mpi_args += ["--mca", "oob_tcp_if_include", interface, "--mca", "btl_tcp_if_include", interface]

    options.update(hostfile=hostfile, binary=binary, mpi_args=mpi_args)
    return options


def correct_contrast_mpi(image_file):
    """Vrne sliko s popravljenim kontrastom (BGR, za YOLO) in podatke o delitvi dela med procesi."""
    image = load_rgb(image_file)

    # Uvoz je tukaj, da strežnik deluje tudi brez mape PPR (npr. v Dockerju).
    from PPR.image_runner import correct_contrast

    options = runner_options()
    deadline = time.monotonic() + options["timeout"]

    with tempfile.TemporaryDirectory(prefix="gymmer-orv-") as temp_dir:
        source = Path(temp_dir) / "input.ppm"
        corrected = Path(temp_dir) / "corrected.ppm"
        image.save(source)

        if not mpi_lock.acquire(timeout=options["timeout"]):
            raise TimeoutError("Previous MPI job did not finish in time.")
        try:
            # Čakanje na prejšnji zagon šteje v isto časovno omejitev.
            options["timeout"] = max(0.1, deadline - time.monotonic())
            result = correct_contrast(source, corrected, **options)
        finally:
            mpi_lock.release()

        with Image.open(corrected) as processed:
            pixels = cv.cvtColor(np.array(processed), cv.COLOR_RGB2BGR)

    metrics = {key: result[key] for key in ("width", "height", "processes", "gather", "timing", "ranks")}
    metrics["launch_seconds"] = result["runner_timing"]["launch_seconds"]
    return pixels, metrics
