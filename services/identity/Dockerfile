# syntax=docker/dockerfile:1
# Build from the repository root:  docker build -f services/identity/Dockerfile -t ft-identity .

# ---- build: full workspace install, bundle with tsup ----
FROM node:25-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci --no-audit --no-fund \
 && npm run build -w @ft/identity-service

# ---- deps: production dependencies of the identity workspace only ----
FROM node:25-alpine AS deps
WORKDIR /app
COPY . .
RUN npm ci --omit=dev --workspace @ft/identity-service --no-audit --no-fund

# ---- runtime: dist + migrations + production node_modules, non-root ----
FROM node:25-alpine AS runtime
ENV NODE_ENV=production \
    PORT=4001
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/services/identity/package.json ./services/identity/package.json
COPY --from=build --chown=node:node /app/services/identity/dist ./services/identity/dist
# Migrations run on boot (main.ts resolves ../drizzle relative to dist/main.js).
COPY --from=build --chown=node:node /app/services/identity/drizzle ./services/identity/drizzle
USER node
EXPOSE 4001
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health/live" >/dev/null || exit 1
CMD ["node", "services/identity/dist/main.js"]
