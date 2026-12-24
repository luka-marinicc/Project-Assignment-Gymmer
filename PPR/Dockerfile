# The same Ubuntu release as in development, so Open MPI, g++ and Python have the same versions.
FROM ubuntu:24.04

RUN apt-get update \
    && apt-get install -y --no-install-recommends g++ libopenmpi-dev make openmpi-bin python3 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY Makefile ./
COPY src ./src
RUN make

COPY image_runner.py ./

# Allows more processes than CPU cores, so 4 processes also start on a small computer.
ENV OMPI_MCA_rmaps_base_oversubscribe=1

# The Ubuntu image already has this regular user with ID 1000.
USER ubuntu

ENTRYPOINT ["python3", "/app/image_runner.py"]
