# syntax=docker/dockerfile:1.7
# Build from the repository root (workspace packages are needed):
#   docker build -f services/notifications/Dockerfile -t flytogether/notifications .
# services/notifications/Dockerfile.dockerignore keeps node_modules, .data and secrets out of the context.

# ---- build: install all deps, bundle the service (workspace @ft/* packages are inlined by tsup)
FROM node:20-alpine AS build
WORKDIR /repo
COPY . .
RUN npm ci --workspace @ft/notifications-service --include-workspace-root \
 && npm run build -w @ft/notifications-service

# ---- prod-deps: only the service's runtime npm dependencies
FROM node:20-alpine AS prod-deps
WORKDIR /repo
COPY . .
RUN npm ci --omit=dev --workspace @ft/notifications-service --ignore-scripts

# ---- runtime: non-root, no sources, no dev tooling
FROM node:20-alpine AS runtime
ENV NODE_ENV=production \
    PORT=4003
WORKDIR /app
COPY --from=prod-deps --chown=node:node /repo/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/services/notifications/dist ./dist
COPY --from=build --chown=node:node /repo/services/notifications/drizzle ./drizzle
USER node
EXPOSE 4003
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/health/live" || exit 1
CMD ["node", "dist/main.js"]
