import io
import json
import os
import shutil
import subprocess
import sys

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageOps

import api
import mpi_contrast
from PPR.image_runner import DEFAULT_BINARY, parser

URL = "/ppr/predict/food"
SETTINGS = (
    "PPR_PROCESSES", "PPR_TIMEOUT", "PPR_HOSTFILE", "PPR_BINARY",
    "PPR_INTERFACE", "PPR_HWLOC_NO_GL", "PPR_LAUNCH_AGENT",
)

needs_mpi = pytest.mark.skipif(
    shutil.which("mpirun") is None or not DEFAULT_BINARY.is_file(),
    reason="Potrebna sta Open MPI in program iz make -C PPR.",
)


@pytest.fixture(autouse=True)
def default_settings(monkeypatch):
    """Nastavitve razvijalčevega računalnika ne smejo vplivati na teste."""
    for name in SETTINGS:
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def client():
    return TestClient(api.app)


@pytest.fixture
def model_images(monkeypatch):
    """Namesto YOLO: shrani slike, ki bi jih dobil model."""
    images = []

    def detect(img, model_path):
        images.append(img)
        return json.dumps({"found": [{"food": "Pizza", "confidence": 0.9}]})

    monkeypatch.setattr(api, "detect_food", detect)
    return images


@pytest.fixture
def mpi_calls(monkeypatch):
    """Namesto mpirun: sliko obrne v negativ, da jo ločimo od izvirne in od CLAHE."""
    calls = []

    def run(source, output, **options):
        with Image.open(source) as image:
            result = ImageOps.invert(image)
        result.save(output)
        calls.append({"folder": source.parent, "result": np.array(result), "options": options})
        return {
            "width": result.width, "height": result.height, "processes": options["processes"],
            "gather": "MPI_Gather", "timing": {}, "ranks": [],
            "runner_timing": {"launch_seconds": 0.1},
            "input": str(source), "output": str(output),
        }

    monkeypatch.setattr("PPR.image_runner.correct_contrast", run)
    return calls


def upload(client, image):
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return client.post(URL, files={"file": ("kosilo.png", buffer.getvalue(), "image/png")})


def random_image(width, height):
    pixels = np.random.default_rng(1).integers(0, 256, (height, width, 3), dtype=np.uint8)
    return Image.fromarray(pixels)


def test_model_gets_exactly_the_image_corrected_by_mpi(client, mpi_calls, model_images):
    response = upload(client, random_image(1200, 800))

    assert response.status_code == 200
    call = mpi_calls[0]
    assert call["result"].shape == (682, 1024, 3)  # pomanjšano pred pošiljanjem procesom
    np.testing.assert_array_equal(model_images[0], call["result"][:, :, ::-1])  # BGR, brez CLAHE

    data = response.json()
    assert data["found"] == [{"food": "Pizza", "confidence": 0.9}]
    assert data["ppr"]["processes"] == 4
    assert "input" not in data["ppr"] and "output" not in data["ppr"]
    assert not call["folder"].exists()


def test_invalid_image_is_rejected_before_mpi(client, mpi_calls, model_images):
    response = client.post(URL, files={"file": ("kosilo.jpg", b"to ni slika", "image/jpeg")})

    assert response.status_code == 400
    assert mpi_calls == [] and model_images == []


@pytest.mark.parametrize("error, status", [
    (TimeoutError("luka@worker"), 504),
    (RuntimeError("MPI exited with code 1: luka@worker"), 503),
    (FileNotFoundError("/home/luka/contrast_mpi"), 503),
])
def test_mpi_failure_is_not_a_result(client, monkeypatch, model_images, error, status):
    def fail(*args, **options):
        raise error

    monkeypatch.setattr("PPR.image_runner.correct_contrast", fail)
    response = upload(client, random_image(8, 8))

    assert response.status_code == status
    assert "luka" not in response.text  # podrobnosti so samo v dnevniku strežnika
    assert model_images == []


def test_server_without_ppr_folder_reports_unavailable(client, monkeypatch, model_images):
    monkeypatch.setitem(sys.modules, "PPR.image_runner", None)

    assert upload(client, random_image(8, 8)).status_code == 503


def test_second_request_does_not_start_mpi_while_first_is_running(client, monkeypatch, mpi_calls, model_images):
    monkeypatch.setenv("PPR_TIMEOUT", "0.1")
    with mpi_contrast.mpi_lock:
        response = upload(client, random_image(8, 8))

    assert response.status_code == 504
    assert mpi_calls == []


def test_without_hostfile_only_this_computer_is_used():
    assert mpi_contrast.runner_options() == {
        "processes": 4, "timeout": 20.0, "mpi_args": ["--oversubscribe"],
    }


@pytest.mark.skipif(os.name != "posix", reason="Skripta teče v Linuxu/WSL.")
@pytest.mark.parametrize("extra", [
    {},
    {"PPR_HWLOC_NO_GL": "1"},
    {"PPR_INTERFACE": ""},
    {"PPR_BINARY": "/opt/gymmer-ppr/contrast_mpi"},
])
def test_distributed_options_match_run_distributed_script(tmp_path, monkeypatch, extra):
    """Strežnik mora MPI zagnati z istimi argumenti kot PPR/scripts/run_distributed.sh."""
    original = mpi_contrast.PROJECT_ROOT / "PPR" / "scripts" / "run_distributed.sh"
    script = tmp_path / "run_distributed.sh"
    script.write_text(original.read_text(encoding="utf-8"), encoding="utf-8", newline="\n")
    runtime = tmp_path / ".local" / "lib" / "gymmer-ppr"
    runtime.mkdir(parents=True)
    (runtime / "orted_no_gl.sh").touch(mode=0o755)

    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("HWLOC_COMPONENTS", "")  # po testu se obnovi
    for name, value in extra.items():
        monkeypatch.setenv(name, value)

    # Namesto Pythona pokličemo echo, da dobimo argumente, ki bi jih skripta podala.
    printed = subprocess.run(
        ["bash", str(script), "/hosts", "/in.png", "/out.png"],
        env={**os.environ, "PPR_PYTHON": "echo"}, capture_output=True, text=True, check=True,
    ).stdout.split()
    expected = parser().parse_args(printed[1:])

    monkeypatch.setenv("PPR_HOSTFILE", "/hosts")
    options = mpi_contrast.runner_options()

    assert options["mpi_args"] == expected.mpi_arg
    assert options["binary"] == str(expected.binary)
    assert options["hostfile"] == str(expected.hostfile)


@needs_mpi
@pytest.mark.parametrize("height, rows", [(768, [192, 192, 192, 192]), (767, [192, 192, 192, 191])])
def test_real_mpi_result_matches_formula(client, model_images, height, rows):
    image = random_image(1024, height)
    response = upload(client, image)

    assert response.status_code == 200, response.text
    values = (np.asarray(image, dtype=np.float32) - 128) * np.float32(1.2) + 128
    expected = np.clip(values, 0, 255).astype(np.uint8)
    np.testing.assert_array_equal(model_images[0][:, :, ::-1], expected)
    assert [rank["rows"] for rank in response.json()["ppr"]["ranks"]] == rows


@needs_mpi
def test_food_is_recognised_after_real_mpi(client):
    with open("test-images/burger.jpg", "rb") as image_file:
        response = client.post(URL, files={"file": ("burger.jpg", image_file, "image/jpeg")})

    assert response.status_code == 200, response.text
    assert len(response.json()["found"]) > 0, "Model ni prepoznal nobene hrane na sliki"
