#!/usr/bin/env bash
set -euo pipefail

# Reproducible Scratch-Database Proof Runner for A13 v8 Edition Management & Catalogue
# Runs all production migrations (202612190001..202612240009) + A13 v8 migration twice
# inside an isolated PostgreSQL 16 Docker container and executes scripts/verify-a13-v8-scratch.sql.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
CONTAINER_NAME="asp-a13-v8-scratch-$$"
PG_IMAGE="${PG_IMAGE:-postgres:16-alpine}"

cleanup() {
  docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "Starting isolated PostgreSQL 16 container (${CONTAINER_NAME})..."
docker run -d --name "${CONTAINER_NAME}" \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=postgres \
  "${PG_IMAGE}" >/dev/null

# Wait for PostgreSQL readiness
for _ in $(seq 1 30); do
  if docker exec "${CONTAINER_NAME}" pg_isready -U postgres >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

run_sql() {
  docker exec -i "${CONTAINER_NAME}" psql -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"
}

# 1. Bootstrap minimal Supabase-compatible roles, schemas, auth.users, auth.uid(), and extensions
run_sql -q <<'SQL'
create schema if not exists auth;
create schema if not exists extensions;
create schema if not exists storage;

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end $$;

grant usage on schema public, auth, extensions to anon, authenticated, service_role;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function auth.role()
returns text
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user);
$$;

grant execute on function auth.uid() to public, anon, authenticated, service_role;
grant execute on function auth.role() to public, anon, authenticated, service_role;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text not null
);

alter table storage.objects enable row level security;

create or replace function storage.foldername(name text)
returns text[]
language sql
immutable
as $$
  select string_to_array(name, '/');
$$;
SQL

echo "Replaying production migrations (202612190001 through 202612240009)..."
for f in $(ls "${REPO_ROOT}"/supabase/migrations/2026121*.sql "${REPO_ROOT}"/supabase/migrations/20261222*.sql "${REPO_ROOT}"/supabase/migrations/20261223*.sql "${REPO_ROOT}"/supabase/migrations/20261224*.sql | sort); do
  base="$(basename "${f}")"
  echo "  -> ${base}"
  if [[ "${base}" == "202612240003_a8_fix_settings_and_official_values.sql" ]]; then
    run_sql -q -c "drop function if exists public.update_programme_fee(text, boolean, bigint, text);"
  fi
  run_sql -q < "${f}"
done

A13_SQL="${REPO_ROOT}/supabase/migrations/202612250001_a13_v8_edition_management_and_catalogue.sql"
echo "Applying A13 v8 migration (Pass 1)..."
run_sql -q < "${A13_SQL}"

echo "Running A13 v8 verification assertions (Tests 1-8 + Defect 5 dual-row & archived seed setup)..."
run_sql < "${REPO_ROOT}/scripts/verify-a13-v8-scratch.sql"

echo "Re-applying A13 v8 migration (Pass 2 — testing idempotency, archived preservation, and dual-row conflict handling)..."
run_sql -q < "${A13_SQL}"

# Verify Defect 5 post-rerun assertions
run_sql <<'SQL'
do $$
declare
  v_arch record;
  v_unrel record;
begin
  select * into v_arch from public.programme_editions
  where id = '99999999-9999-4999-8999-999999999991'::uuid;
  if not found then
    raise exception 'FAIL T9a: Custom-UUID natural-key AJIC Vol 1 Issue 1 row missing after migration re-run';
  end if;
  if v_arch.status <> 'archived' then
    raise exception 'FAIL T9b: Migration re-run resurrected archived seed back to %', v_arch.status;
  end if;
  if v_arch.title <> 'Operator Custom Title — Archived Vol 1 Issue 1' then
    raise exception 'FAIL T9c: Migration re-run overwrote operator-set title with %', v_arch.title;
  end if;
  if v_arch.published_at is not null then
    raise exception 'FAIL T9d: Migration re-run invented published_at (%)', v_arch.published_at;
  end if;

  select * into v_unrel from public.programme_editions
  where id = '11111111-1111-4111-8111-111111111111'::uuid;
  if not found or v_unrel.volume_number <> 9 or v_unrel.title <> 'Unrelated Edition Holding Fixed Seed UUID' then
    raise exception 'FAIL T9e: Unrelated row holding fixed UUID was modified: %', row_to_json(v_unrel);
  end if;

  raise notice '[PASS] Test 9 (Defect 5): Re-running A13 v8 migration preserves archived status, preserves operator title, preserves NULL published_at, and resolves dual-row fixed-UUID vs natural-key without collision.';
end $$;
\echo '================================================================================'
\echo 'ALL 9 A13 v8 SCRATCH DATABASE VERIFICATION GROUPS PASSED (100% SUCCESS)'
\echo '================================================================================'
SQL
