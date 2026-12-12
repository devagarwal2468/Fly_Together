# syntax=docker/dockerfile:1
# Build from the repository root (the service bundles the workspace packages it depends on):
#   docker build -f services/groups/Dockerfile -t flytogether/groups .

# ---- build: compile and bundle the service (workspace packages are TypeScript sources) ----
FROM node:24-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/domain/package.json packages/domain/
COPY packages/contracts/package.json packages/contracts/
COPY packages/platform/package.json packages/platform/
COPY services/groups/package.json services/groups/
RUN npm ci --workspace @ft/groups-service --include-workspace-root --no-audit --no-fund
COPY packages packages
COPY services/groups services/groups
RUN npm run build -w @ft/groups-service

# ---- deps: production dependencies only (no drizzle-kit, no test tooling) ----
FROM node:24-alpine AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/domain/package.json packages/domain/
COPY packages/contracts/package.json packages/contracts/
COPY packages/platform/package.json packages/platform/
COPY services/groups/package.json services/groups/
RUN npm ci --omit=dev --workspace @ft/groups-service --no-audit --no-fund

# ---- runtime ----
FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
    PORT=4002 \
    HOST=0.0.0.0
WORKDIR /app
COPY --from=deps --chown=node:node /repo/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/services/groups/dist ./dist
COPY --chown=node:node services/groups/drizzle ./drizzle
COPY --chown=node:node services/groups/package.json ./package.json
USER node
EXPOSE 4002
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4002)+'/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
