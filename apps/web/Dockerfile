# syntax=docker/dockerfile:1.7
# FlyTogether web (Next.js BFF). Build from the repo root so workspace packages are available:
#   docker build -f apps/web/Dockerfile -t flytogether-web .
#   docker run -p 3000:3000 -e GATEWAY_URL=http://gateway:4000 flytogether-web
# The build downloads Google Fonts (next/font self-hosts them), so it needs network access.

ARG NODE_IMAGE=node:24-alpine

# 1) Only the manifests, so `npm ci` stays cached until a package.json or the lockfile changes.
FROM ${NODE_IMAGE} AS manifests
WORKDIR /src
COPY . .
RUN mkdir /out \
 && find . -name package.json -not -path '*/node_modules/*' | tar -cf - -T - | tar -xf - -C /out \
 && cp package-lock.json /out/

# 2) Install all workspace dependencies from the root lockfile.
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat
COPY --from=manifests /out/ ./
RUN npm ci --no-audit --no-fund

# 3) Build the standalone server.
FROM ${NODE_IMAGE} AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/ ./
COPY . .
# public/ may be empty (git does not track empty dirs); the runner copies it either way.
RUN mkdir -p apps/web/public && npm run build -w @ft/web

# 4) Minimal runtime: traced server + static assets, non-root.
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs
# outputFileTracingRoot is the repo root, so the server lives at apps/web/server.js.
COPY --from=build --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public
USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]
