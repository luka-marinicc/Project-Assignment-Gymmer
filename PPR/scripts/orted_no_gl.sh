#!/bin/sh
export HWLOC_COMPONENTS=-gl
exec /usr/bin/orted "$@"
