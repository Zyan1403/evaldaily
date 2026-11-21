# evaldaily position pipeline: Python 3.12 + python-chess + the official Stockfish 18 release binary.
FROM python:3.12-slim

# Official release asset. avx2 suits any x86-64 CPU from roughly 2015 onwards; pass
# --build-arg SF_ARCH=x86-64-sse41-popcnt (or x86-64) for older machines.
ARG SF_VERSION=18
ARG SF_ARCH=x86-64-avx2
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
 && curl -fsSL -o /tmp/sf.tar "https://github.com/official-stockfish/Stockfish/releases/download/sf_${SF_VERSION}/stockfish-ubuntu-${SF_ARCH}.tar" \
 && mkdir /tmp/sf && tar -xf /tmp/sf.tar -C /tmp/sf \
 && find /tmp/sf -type f -name "stockfish-ubuntu-*" -exec install -m 0755 {} /usr/local/bin/stockfish \; \
 && rm -rf /tmp/sf /tmp/sf.tar \
 && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*

WORKDIR /pipeline
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
ENV PYTHONUNBUFFERED=1
ENTRYPOINT ["python", "-m", "evalio_pipeline"]
