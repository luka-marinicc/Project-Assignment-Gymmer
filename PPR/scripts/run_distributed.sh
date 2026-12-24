#!/usr/bin/env bash
# Corrects the contrast of a PPM image with MPI on the available computers from a hostfile.
# Settings and MPI options are the same as in ORV/mpi_contrast.py.
set -euo pipefail

if [[ $# -ne 3 ]]; then
    cat >&2 <<EOF
Usage: $0 HOSTFILE INPUT.ppm OUTPUT.ppm

The first computer in HOSTFILE must be this computer.

Environment variables:
  PPR_PROCESSES     number of MPI processes (default: 4)
  PPR_TIMEOUT       seconds, including the check of the computers (default: 20)
  PPR_BINARY        MPI program, same absolute path on every computer
                    (default: ~/.local/lib/gymmer-ppr/contrast_mpi)
  PPR_INTERFACE     network interface, empty to let MPI choose (default: tailscale0)
  PPR_HWLOC_NO_GL   1 if MPI hangs in WSL (default: 0)
  PPR_LAUNCH_AGENT  used only with PPR_HWLOC_NO_GL=1
                    (default: orted_no_gl.sh next to PPR_BINARY)
  PPR_PYTHON        Python interpreter (default: python3)
EOF
    exit 2
fi

runner="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/image_runner.py"
binary="${PPR_BINARY:-$HOME/.local/lib/gymmer-ppr/contrast_mpi}"
interface="${PPR_INTERFACE-tailscale0}"  # an empty value is kept

mpi_args=(--map-by node --rank-by node --bind-to none --stdin none
          --mca pml ob1 --mca btl self,vader,tcp)

if [[ "${PPR_HWLOC_NO_GL:-0}" == 1 ]]; then
    # The hwloc GL component can hang in WSL. The launch agent disables it on remote computers.
    export HWLOC_COMPONENTS=-gl
    agent="${PPR_LAUNCH_AGENT:-$(dirname "$binary")/orted_no_gl.sh}"
    mpi_args+=(-x HWLOC_COMPONENTS --mca orte_launch_agent "$agent")
fi

if [[ -n "$interface" ]]; then
    mpi_args+=(--mca oob_tcp_if_include "$interface" --mca btl_tcp_if_include "$interface")
fi

exec "${PPR_PYTHON:-python3}" "$runner" \
    --hostfile "$1" --input "$2" --output "$3" \
    --processes "${PPR_PROCESSES:-4}" --timeout "${PPR_TIMEOUT:-20}" --binary "$binary" \
    "${mpi_args[@]/#/--mpi-arg=}"
