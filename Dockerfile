# syntax=docker/dockerfile:1

# ---------- 1. Build the Next.js app ----------
FROM node:22-slim AS builder
WORKDIR /app

# Install deps from the lockfile first (better layer caching).
COPY package.json package-lock.json ./
RUN npm ci

# Build. `output: "standalone"` in next.config.js emits .next/standalone.
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---------- 2. Runtime image ----------
FROM node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# External OSINT tools that run as subprocesses at request time:
#   - nmap            → active port/service scan connector
#   - holehe, maigret → Python CLIs, installed globally via pipx
# pipx drops the entry-point scripts into /usr/local/bin (on PATH), so the
# connectors find `holehe` / `maigret` / `nmap` without extra env vars.
ENV PIPX_HOME=/opt/pipx
ENV PIPX_BIN_DIR=/usr/local/bin
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        nmap python3 python3-pip pipx ca-certificates \
    && pipx install holehe \
    && pipx install maigret \
    && apt-get purge -y python3-pip \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/*

# Copy the standalone server, static assets and public files.
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

EXPOSE 3000
CMD ["node", "server.js"]
