# PPR: contrast correction with MPI

Corrects the contrast of an image with several MPI processes, on one computer or on several. The ORV server uses it to prepare food photos for YOLO.

**Status:** local execution and distributed execution across two physical computers are verified with 1, 2 and 4 processes. See [Verified results](#verified-results).

## Architecture

```text
ORV /ppr/predict/food ─┐
run_distributed.sh ────┼─> image_runner.py ─> mpirun ─> contrast_mpi (C++)
benchmark.py ──────────┘
```

| File | Purpose |
| ---- | ------- |
| `src/contrast_mpi.cpp` | MPI program: PPM in, corrected PPM and JSON out |
| `image_runner.py` | Starts `mpirun`, skips offline computers, returns the JSON |
| `scripts/run_distributed.sh` | Runner with the options for several computers |
| `benchmark.py` | Compares 1, 2 and 4 processes |
| `Dockerfile` | Standalone image; ORV has its own in `ORV/Dockerfile` |

The algorithm:

1. Rank 0 reads the image and sends all of it to every process with `MPI_Bcast`.
2. Every process corrects its own rows. If the rows do not divide evenly, the first processes get one more.
3. For each colour value: `(value - 128) * 1.2 + 128`, limited to 0–255, fraction dropped.
4. Rank 0 collects the rows with `MPI_Gather`, or `MPI_Gatherv` if the parts differ in size, and writes the output.

Each pixel is independent, so the output is identical for every number of processes.

## Build and run

You need Linux or WSL. The runner uses only the Python standard library.

```bash
sudo apt install -y build-essential openmpi-bin libopenmpi-dev python3
cd PPR
make        # creates build/contrast_mpi
```

Run the commands below from `PPR`, unless stated otherwise. The input must be a binary 8-bit PPM (`P6`). To convert a photo, use for example Pillow (`pip install Pillow`):

```bash
python3 -c "from PIL import Image; Image.open('../ORV/test-images/burger.jpg').convert('RGB').save('/tmp/input.ppm')"
```

Run the MPI program directly:

```bash
mpirun --oversubscribe -np 4 build/contrast_mpi /tmp/input.ppm /tmp/output.ppm
```

`--oversubscribe` allows more processes than CPU cores.

## Python runner

```bash
python3 image_runner.py --input /tmp/input.ppm --output /tmp/output.ppm \
  --processes 4 --mpi-arg=--oversubscribe
```

Other options are `--timeout` (default 20 s), `--binary` and `--hostfile`. `--mpi-arg` passes one argument to `mpirun` and can be repeated. On failure the CLI prints `Error: ...` and exits with code 1.

From Python:

```python
from image_runner import correct_contrast

result = correct_contrast("/tmp/input.ppm", "/tmp/output.ppm", processes=4,
                          mpi_args=["--oversubscribe"])
```

Both return the same JSON (`ranks` is shortened here):

```json
{"width": 1600, "height": 900, "processes": 4, "gather": "MPI_Gather",
 "timing": {"algorithm_seconds": 0.0075},
 "ranks": [{"rank": 0, "host": "node1", "first_row": 0, "rows": 225}],
 "runner_timing": {"launch_seconds": 0.34}}
```

- **`algorithm_seconds`** is measured on rank 0 inside the program: sending the pixels, correcting the rows and collecting them. It does not include MPI startup or reading and writing files.
- **`launch_seconds`** is measured in Python around the whole `mpirun` call: startup, file access, the algorithm and shutdown. It does not include the SSH check of the computers.

Use the first to judge the parallel algorithm and the second to see what the caller waits for.

## FastAPI integration

ORV exposes `POST /ppr/predict/food`, with the image in the multipart field `file`:

```bash
curl -F "file=@ORV/test-images/burger.jpg" http://localhost:8001/ppr/predict/food   # from the repository root
```

ORV applies the EXIF rotation, reduces the width to at most 1024 px, runs MPI and gives the result to YOLO. The response is the same as from `/predict/food`, plus a `ppr` key with the JSON above, where `launch_seconds` is directly under `ppr`.

Errors are `400` (not an image), `503` (MPI could not run) and `504` (timeout). Only one MPI job runs at a time; waiting for the previous one counts towards the timeout. Setup and the `PPR_*` settings are in [ORV/README.md](../ORV/README.md#post-pprpredictfood).

## Several computers

> Verified on two physical computers (LUKA and SapphireOS) using Open MPI 4.1.6, SSH and Tailscale. The WSL workaround below was enabled during verification.

1. Install the same Open MPI version on all computers and connect them with Tailscale. `tailscale status` must list them.
2. Set up SSH login with a key from the first computer to the others. This must work without any question:

   ```bash
   ssh -o BatchMode=yes worker true
   ```

   `worker` is the Tailscale name or an alias from `~/.ssh/config`. If the user names differ, set `User` there.
3. Install the program on the **same absolute path** on every computer. Copying the binary requires compatible systems; otherwise build it on each computer.

   ```bash
   install -D build/contrast_mpi ~/.local/lib/gymmer-ppr/contrast_mpi
   ssh worker mkdir -p .local/lib/gymmer-ppr
   scp build/contrast_mpi worker:.local/lib/gymmer-ppr/
   ```

   If the home folders have different paths, use a common path and set `PPR_BINARY`.
4. Create a hostfile, for example `~/ppr-hosts`, with **this computer first**:

   ```text
   localhost slots=2
   worker slots=2
   ```

5. Run:

   ```bash
   scripts/run_distributed.sh ~/ppr-hosts /tmp/input.ppm /tmp/output.ppm
   ```

   `host` in `ranks` shows which computers were really used. Run the script without arguments to see its settings. For a network other than Tailscale, set `PPR_INTERFACE`.

**Fallback.** Before each run the runner checks every remote computer through SSH: it must respond and have the program. Computers that fail are skipped. If none remain, MPI runs locally with the same number of processes. If a computer fails *after* this check, the run ends with an error or timeout; it is not repeated locally.

**If MPI hangs in WSL**, set `PPR_HWLOC_NO_GL=1`. For several computers, also create this file on each of them, next to the program:

```bash
cat > ~/.local/lib/gymmer-ppr/orted_no_gl.sh <<'SH'
#!/bin/sh
export HWLOC_COMPONENTS=-gl
exec /usr/bin/orted "$@"
SH
chmod +x ~/.local/lib/gymmer-ppr/orted_no_gl.sh
```

## Docker

Run these from the repository root. Containers run MPI locally only.

**Standalone PPR:**

```bash
docker build -t gymmer-ppr PPR
mkdir -p data && cp /tmp/input.ppm data/
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD/data:/data" \
  gymmer-ppr --input /data/input.ppm --output /data/output.ppm --processes 4
```

**ORV with PPR** (Compose requires `ORV/.env` and `RAI/backend/.env`; create them from the example files next to them):

```bash
docker compose up --build orv-api
```

The build downloads several GB, because `ultralytics` installs the CUDA packages. The container runs as user ID 1000, which must be able to write to `ORV/test-images`. Leave `PPR_HOSTFILE` and host paths in `PPR_BINARY` unset in `ORV/.env`.

## Tests and benchmark

```bash
python3 -m unittest discover -s tests -v
python3 benchmark.py                          # 1, 2 and 4 processes, 4096 x 3072, 5 runs each
python3 benchmark.py --input /tmp/input.ppm --repeats 10
```

The benchmark also checks that all outputs are identical. It accepts `--hostfile`, `--binary` and `--mpi-arg` like the runner. The ORV tests run with `pytest` from `ORV`.

## Verified results

| What | Status |
| ---- | ------ |
| Native run with 1, 2 and 4 processes | Verified, identical outputs |
| Fallback when the other computer is offline | Verified |
| Standalone Docker image with 1, 2 and 4 processes | Verified, identical to native |
| ORV container with real MPI and YOLO | Verified with **CPU** versions of the Python packages |
| ORV image with the default **CUDA** packages | **Not verified**: the download was too slow to finish the build |
| Two real computers through SSH and Tailscale | Verified, correct rank placement and identical outputs with 1, 2 and 4 processes |

Local benchmark (Ryzen 7 8845HS, WSL2, Open MPI 4.1.6, 4096 × 3072, median of 5 runs):

| Processes | Algorithm | Speedup | Whole launch | Speedup |
| --------- | --------- | ------- | ------------ | ------- |
| 1 | 153.0 ms | 1.00 | 510.1 ms | 1.00 |
| 2 | 97.0 ms | 1.58 | 460.1 ms | 1.11 |
| 4 | 81.1 ms | 1.89 | 460.9 ms | 1.11 |

The whole launch gains little, because MPI startup and file access do not get faster with more processes.

### Two-computer verification (24 December 2026)

Tested the implementation at `d9190a4` on the laptop (LUKA, WSL2) and desktop (SapphireOS), with Open MPI 4.1.6, a direct Tailscale connection verified before execution, and the same executable installed on both computers. The input was a deterministic 1024 × 768 RGB PPM image. Each configuration was run once.

| Processes | LUKA ranks | SapphireOS ranks | Rows per rank | Algorithm | Whole MPI launch |
| --------- | ---------- | ---------------- | ------------- | --------- | ---------------- |
| 1 | 1 | 0 | 768 | 8.52 ms | 0.538 s |
| 2 | 1 | 1 | 384 | 1.603 s | 2.109 s |
| 4 | 2 | 2 | 192 | 7.025 s | 7.526 s |

All three configurations used `MPI_Gather`, covered every row, and produced byte-identical output files (SHA-256: `6c2791dca6a44a4ca9ef81fb26148ac116499f4ffe88b273e365b55015a62c8a`). The rank metadata confirms that both physical computers participated in the two- and four-process runs.

Distributed runs were slower than the single-process run in this measurement, consistent with the cost of sending the full image and collecting the results across the network. These are individual verification runs, not benchmark medians; they do not establish typical performance. The separate local benchmark above uses a larger image.

## Known limitations

- Only 8-bit `P6` PPM is supported, with less than 2 GiB of pixel data.
- Every process receives the whole image, not just its rows. This costs memory, and network time on several computers.
- Every call starts MPI again, so for small images startup takes longer than the correction.
- The ORV container has a different Open MPI version (5.0.7) than Ubuntu 24.04 (4.1.6). Do not combine them in one run.
