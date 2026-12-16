# syntax=docker/dockerfile:1
# All-in-one image for small hosts (Render free web service): identity, groups, notifications and
# flights on 127.0.0.1, only the gateway on $PORT. See deploy/render/launch.mjs and docs/DEPLOYMENT_GUIDE.md.
# Build from the repository root:  docker build -f deploy/render/Dockerfile -t ft-all-in-one .

# ---- build: full workspace install, bundle the five services with tsup ----
FROM node:24-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci --no-audit --no-fund \
 && npm run build -w @ft/identity-service -w @ft/groups-service \
      -w @ft/notifications-service -w @ft/flights-service -w @ft/gateway-service

# ---- deps: production dependencies of the five service workspaces only ----
FROM node:24-alpine AS deps
WORKDIR /app
COPY . .
RUN npm ci --omit=dev --no-audit --no-fund \
      --workspace @ft/identity-service --workspace @ft/groups-service \
      --workspace @ft/notifications-service --workspace @ft/flights-service \
      --workspace @ft/gateway-service

# ---- runtime: bundles + migrations + launcher + demo seed, non-root ----
FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
    PORT=10000
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/services/identity/package.json ./services/identity/package.json
COPY --from=build --chown=node:node /app/services/identity/dist ./services/identity/dist
COPY --from=build --chown=node:node /app/services/identity/drizzle ./services/identity/drizzle
COPY --from=build --chown=node:node /app/services/groups/package.json ./services/groups/package.json
COPY --from=build --chown=node:node /app/services/groups/dist ./services/groups/dist
COPY --from=build --chown=node:node /app/services/groups/drizzle ./services/groups/drizzle
COPY --from=build --chown=node:node /app/services/notifications/package.json ./services/notifications/package.json
COPY --from=build --chown=node:node /app/services/notifications/dist ./services/notifications/dist
COPY --from=build --chown=node:node /app/services/notifications/drizzle ./services/notifications/drizzle
COPY --from=build --chown=node:node /app/services/flights/package.json ./services/flights/package.json
COPY --from=build --chown=node:node /app/services/flights/dist ./services/flights/dist
COPY --from=build --chown=node:node /app/services/gateway/package.json ./services/gateway/package.json
COPY --from=build --chown=node:node /app/services/gateway/dist ./services/gateway/dist
COPY --from=build --chown=node:node /app/deploy/render/launch.mjs ./deploy/render/launch.mjs
COPY --from=build --chown=node:node /app/scripts/seed.mjs ./scripts/seed.mjs
USER node
EXPOSE 10000
HEALTHCHECK --interval=15s --timeout=3s --start-period=60s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health/ready" >/dev/null || exit 1
CMD ["node", "--max-old-space-size=32", "deploy/render/launch.mjs"]
