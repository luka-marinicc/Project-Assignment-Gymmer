# Builds the MPI program on the same base image, so it uses the same Open MPI version as below.
# "ppr" is the PPR folder, set in docker-compose.yml under additional_contexts.
FROM python:3.12-slim AS ppr-build

RUN apt-get update \
    && apt-get install -y --no-install-recommends g++ libopenmpi-dev make \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /PPR

COPY --from=ppr Makefile ./
COPY --from=ppr src ./src
RUN make

FROM python:3.12-slim

WORKDIR /app

# Install system dependencies required for OpenCV
RUN apt-get update && apt-get install -y libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Open MPI for /ppr/predict/food
RUN apt-get update \
    && apt-get install -y --no-install-recommends openmpi-bin \
    && rm -rf /var/lib/apt/lists/*

# mpi_contrast.py looks for PPR next to /app, where the ./ORV:/app volume does not hide it.
COPY --from=ppr image_runner.py /PPR/
COPY --from=ppr-build /PPR/build/contrast_mpi /PPR/build/

# MPI must not run as root. ID 1000 is the usual first user on Linux, so the server can
# also write to the mounted ORV folder.
RUN useradd --uid 1000 --create-home gymmer && chown gymmer:gymmer /app
COPY --chown=gymmer:gymmer . .
USER gymmer

EXPOSE 8001

CMD ["python", "api.py"]
