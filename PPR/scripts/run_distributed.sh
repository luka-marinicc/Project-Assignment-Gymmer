#!/usr/bin/env bash
set -euo pipefail

PPR_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
PPR_PYTHON="${PPR_PYTHON:-python3}"
PPR_BINARY="${PPR_BINARY:-$HOME/.local/lib/gymmer-ppr/contrast_mpi}"
PPR_INTERFACE="${PPR_INTERFACE-tailscale0}"
PPR_HWLOC_NO_GL="${PPR_HWLOC_NO_GL:-0}"
PPR_LAUNCH_AGENT="${PPR_LAUNCH_AGENT:-$(dirname -- "$PPR_BINARY")/orted_no_gl.sh}"

usage() {
    cat <<'HELP'
Usage from the repository root:
  bash PPR/scripts/run_distributed.sh HOSTFILE INPUT OUTPUT.png [PROCESSES=2]
  bash PPR/scripts/run_distributed.sh --benchmark HOSTFILE INPUT RESULTS.csv

Environment:
  PPR_PYTHON     Python with Pillow/numpy; e.g. PPR/.venv/bin/python
  PPR_BINARY     Same absolute executable path on every node
                 Default: $HOME/.local/lib/gymmer-ppr/contrast_mpi
  PPR_INTERFACE Default tailscale0 (Open MPI 4.1.x N03 profile);
                set to an empty string for default network selection.
  PPR_HWLOC_NO_GL Set to 1 for the WSL hwloc GL discovery workaround.
  PPR_LAUNCH_AGENT Same absolute orted_no_gl.sh path on every node;
                 defaults to the directory containing PPR_BINARY.

The hostfile must list the launching computer first, so rank 0 can read
the input and write the output. Prepare SSH and the executable on all nodes.
HELP
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
    usage
    exit 0
fi
PPR_MODE=single
if [[ "${1:-}" == "--benchmark" ]]; then
    PPR_MODE=benchmark
    shift
fi
if [[ $# -lt 3 || $# -gt 4 ]]; then
    usage >&2
    exit 2
fi
PPR_HOSTFILE="$1"
PPR_INPUT="$2"
PPR_OUTPUT="$3"
PPR_PROCESSES="${4:-2}"

PPR_ARGS=(
    --input "$PPR_INPUT" --output "$PPR_OUTPUT"
    --hostfile "$PPR_HOSTFILE" --binary "$PPR_BINARY"
    --mpi-arg=--map-by --mpi-arg=node
    --mpi-arg=--rank-by --mpi-arg=node
    --mpi-arg=--bind-to --mpi-arg=none
    --mpi-arg=--stdin --mpi-arg=none
    --mpi-arg=--mca --mpi-arg=pml --mpi-arg=ob1
    --mpi-arg=--mca --mpi-arg=btl --mpi-arg=self,vader,tcp
)
case "$PPR_HWLOC_NO_GL" in
    0) ;;
    1)
        if [[ "$PPR_LAUNCH_AGENT" != /* || ! -x "$PPR_LAUNCH_AGENT" ]]; then
            printf 'PPR: install an executable orted_no_gl.sh at an absolute path on every node: %s\n' "$PPR_LAUNCH_AGENT" >&2
            exit 2
        fi
        export HWLOC_COMPONENTS=-gl
        PPR_ARGS+=(
            --mpi-arg=-x --mpi-arg=HWLOC_COMPONENTS
            --mpi-arg=--mca --mpi-arg=orte_launch_agent --mpi-arg="$PPR_LAUNCH_AGENT"
        )
        ;;
    *) printf 'PPR: PPR_HWLOC_NO_GL must be 0 or 1.\n' >&2; exit 2 ;;
esac
if [[ -n "$PPR_INTERFACE" ]]; then
    PPR_ARGS+=(
        --mpi-arg=--mca --mpi-arg=oob_tcp_if_include --mpi-arg="$PPR_INTERFACE"
        --mpi-arg=--mca --mpi-arg=btl_tcp_if_include --mpi-arg="$PPR_INTERFACE"
    )
fi

if [[ "$PPR_MODE" == benchmark ]]; then
    exec "$PPR_PYTHON" "$PPR_DIR/benchmark.py" "${PPR_ARGS[@]}" \
        --processes 1 2 4 --repeats 5 --warmups 1
else
    exec "$PPR_PYTHON" "$PPR_DIR/image_runner.py" "${PPR_ARGS[@]}" \
        --processes "$PPR_PROCESSES" --metadata "${PPR_OUTPUT%.*}.json"
fi
