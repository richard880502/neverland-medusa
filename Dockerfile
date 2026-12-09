FROM mirror.gcr.io/library/node:20-bookworm-slim AS builder

WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/package.json
RUN npm ci --include=dev

COPY apps/backend apps/backend
# Zeabur exposes runtime variables while building. Medusa's TypeScript config
# loader needs the development loader during compilation even though the final
# image itself runs with NODE_ENV=production.
RUN NODE_ENV=development npm run build --workspace=@dtc/backend

WORKDIR /app/apps/backend/.medusa/server
RUN npm install --omit=dev

FROM mirror.gcr.io/library/node:20-bookworm-slim AS runtime

ENV NODE_ENV=production
WORKDIR /app
COPY --from=builder /app/apps/backend/.medusa/server ./

EXPOSE 9000
CMD ["sh", "-c", "if [ \"$MEDUSA_WORKER_MODE\" = \"worker\" ]; then npm run start; else npm run predeploy && npm run start; fi"]
