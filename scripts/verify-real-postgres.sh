#!/usr/bin/env bash
# Runs the whole integration suite against a real PostgreSQL 16 server instead of PGlite, so seat
# races and row locks are exercised by real concurrent connections (PGlite has one connection).
# This is the local twin of the CI job "integration-postgres".
#
# Needs: Docker usable by this user. If `docker info` fails with "permission denied", run once:
#   sudo usermod -aG docker "$USER"   # then log out and back in
#
# Usage: npm run verify:postgres
set -euo pipefail

cd "$(dirname "$0")/.."

if ! docker info >/dev/null 2>&1; then
  echo "Docker is not usable by $(id -un). Fix: sudo usermod -aG docker \"\$USER\", then log out and in." >&2
  exit 2
fi

name="ft-verify-pg-$$"
# Throwaway credentials for a container bound to 127.0.0.1 and deleted at exit: never stored.
password="$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM

docker run -d --name "$name" \
  -e POSTGRES_USER=ft -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB=ft \
  -p 127.0.0.1::5432 postgres:16-alpine >/dev/null

for _ in $(seq 1 60); do
  docker exec "$name" pg_isready -U ft -d ft >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$name" pg_isready -U ft -d ft >/dev/null

port="$(docker port "$name" 5432/tcp | head -n1 | sed 's/.*://')"
echo "PostgreSQL $(docker exec "$name" postgres --version | awk '{print $3}') on 127.0.0.1:${port}"

TEST_DATABASE_URL="postgres://ft:${password}@127.0.0.1:${port}/ft" npm run test:integration
