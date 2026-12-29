FROM mirror.gcr.io/library/node:22-bookworm-slim AS builder

WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/package.json
# The Coolify VPS has flaky outbound network. Keep downloaded tarballs in a
# BuildKit cache so a retried build resumes instead of starting over, and
# let npm retry slow fetches instead of failing with ETIMEDOUT.
RUN --mount=type=cache,target=/root/.npm \
    npm ci --include=dev --prefer-offline \
      --fetch-retries=6 --fetch-retry-mintimeout=20000 \
      --fetch-retry-maxtimeout=120000 --fetch-timeout=600000

COPY apps/backend apps/backend
# Zeabur exposes runtime variables while building. Medusa's TypeScript config
# loader needs the development loader during compilation even though the final
# image itself runs with NODE_ENV=production.
RUN NODE_ENV=development npm run build --workspace=@dtc/backend

WORKDIR /app/apps/backend/.medusa/server
# Same cache and retries as npm ci above: almost every package is already in
# the cache from that step, so this rarely needs the network. Without them a
# slow registry left this step hanging for 10+ minutes (2026-12-10).
RUN --mount=type=cache,target=/root/.npm \
    npm install --omit=dev --prefer-offline \
      --fetch-retries=6 --fetch-retry-mintimeout=20000 \
      --fetch-retry-maxtimeout=120000 --fetch-timeout=600000

FROM mirror.gcr.io/library/node:22-bookworm-slim AS runtime

# Coolify runs its health check with curl inside this container and keeps the old version
# running until the new one answers. See "後端的健康檢查" in docs/deploy.md.
RUN apt-get update \
  && apt-get install -y --no-install-recommends curl \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
WORKDIR /app
COPY --from=builder /app/apps/backend/.medusa/server ./

EXPOSE 9000
CMD ["sh", "-c", "if [ \"$MEDUSA_WORKER_MODE\" = \"worker\" ]; then npm run start; else npm run predeploy && npm run start; fi"]
