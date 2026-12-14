# evaldaily answers-video renderer: headless Chromium (Playwright) steps a deterministic HTML page
# frame by frame; ffmpeg encodes the JPEG frames to H.264.
FROM mcr.microsoft.com/playwright:v1.65.1-noble

RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/*

# Deps live outside the bind-mounted repo so the host's (Windows) node_modules never leak in.
WORKDIR /opt/video
COPY package.json ./
RUN npm install --no-audit --no-fund
ENV NODE_PATH=/opt/video/node_modules

WORKDIR /repo
ENTRYPOINT ["/opt/video/node_modules/.bin/tsx", "/repo/video/make.ts"]
