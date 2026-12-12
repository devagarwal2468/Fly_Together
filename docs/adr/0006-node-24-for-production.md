# ADR 0006 — Node.js 24 LTS for production images

Date: 2026-12-12 · Status: accepted

Node.js 20 reached end-of-life on 2026-04-30 (no more security patches). The local development machine still has
Node 20, so the code stays compatible with `>=20.11` and CI tests both 20 and 24, but every Dockerfile uses
`node:24-alpine`. Upgrade local machines to Node 24 when convenient.
