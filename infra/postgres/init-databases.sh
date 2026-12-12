#!/bin/sh
# Runs once, on the first start of the local Postgres container.
# One database and one login role per service (least privilege): a compromised service
# can only reach its own data. The superuser is used for nothing else.
set -eu

create_service_db() {
  db="$1"; password="$2"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    -v db="$db" -v pw="$password" <<'SQL'
CREATE ROLE :"db" LOGIN PASSWORD :'pw';
CREATE DATABASE :"db" OWNER :"db";
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
SQL
}

create_service_db identity "${IDENTITY_DB_PASSWORD:?}"
create_service_db groups "${GROUPS_DB_PASSWORD:?}"
create_service_db notifications "${NOTIFICATIONS_DB_PASSWORD:?}"
