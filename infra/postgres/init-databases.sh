#!/bin/sh
# Creates one database per service on first start of the local Postgres container.
set -eu
for db in identity groups notifications; do
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -c "CREATE DATABASE ${db};"
done
