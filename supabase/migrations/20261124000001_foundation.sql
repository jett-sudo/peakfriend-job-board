-- Foundation: enums, organisations, profiles, access helpers, updated_at and audit triggers.

create schema if not exists private;
grant usage on schema private to authenticated;

-- ── Enums ───────────────────────────────────────────────────────────────────
create type public.app_role        as enum ('admin', 'pm', 'contractor', 'client');
create type public.client_type     as enum ('residential', 'commercial');
create type public.contract_status as enum ('draft', 'active', 'on_hold', 'completed', 'cancelled');
create type public.job_status      as enum ('not_started', 'scoping', 'out_to_bid', 'awarded', 'in_progress', 'complete');
create type public.record_source   as enum ('manual', 'csv', 'hubspot');
create type public.import_status   as enum ('uploaded', 'mapped', 'validated', 'committed', 'failed');
create type public.import_action   as enum ('create', 'update', 'skip');

-- ── Organisations & profiles ───────────────────────────────────────────────
create table public.organisations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) > 0),
  abn         text check (abn ~ '^\d{11}$'),
  ref_prefix  text not null default 'PF' check (ref_prefix ~ '^[A-Z]{1,6}$'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.profiles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  org_id      uuid not null references public.organisations (id) on delete restrict,
  role        public.app_role not null,
  full_name   text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index profiles_org_idx on public.profiles (org_id);

-- ── Access helpers (security definer so policies can read profiles) ────────
create or replace function private.auth_org_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select org_id from public.profiles where user_id = auth.uid()
$$;

create or replace function private.auth_role()
returns public.app_role language sql stable security definer set search_path = '' as $$
  select role from public.profiles where user_id = auth.uid()
$$;

-- Staff = your own team (admin or project manager).
create or replace function private.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select role in ('admin', 'pm') from public.profiles where user_id = auth.uid()),
    false)
$$;

revoke all on function private.auth_org_id(), private.auth_role(), private.is_staff() from public;
grant execute on function private.auth_org_id(), private.auth_role(), private.is_staff() to authenticated;

-- ── updated_at ─────────────────────────────────────────────────────────────
create or replace function private.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger organisations_updated_at before update on public.organisations
  for each row execute function private.set_updated_at();
create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

-- ── Audit log (insert-only, written by trigger) ────────────────────────────
create table public.audit_log (
  id          bigint generated always as identity primary key,
  org_id      uuid,
  table_name  text not null,
  row_id      uuid,
  action      text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  actor       uuid,
  before      jsonb,
  after       jsonb,
  at          timestamptz not null default now()
);
create index audit_log_row_idx on public.audit_log (table_name, row_id);
create index audit_log_org_at_idx on public.audit_log (org_id, at desc);

create or replace function private.audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  insert into public.audit_log (org_id, table_name, row_id, action, actor, before, after)
  values (
    (rec ->> 'org_id')::uuid,
    tg_table_name,
    (rec ->> 'id')::uuid,
    tg_op,
    auth.uid(),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end $$;

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table public.organisations enable row level security;
alter table public.profiles      enable row level security;
alter table public.audit_log     enable row level security;

create policy "Members read their own organisation" on public.organisations
  for select to authenticated using (id = private.auth_org_id());

create policy "Users read their own profile" on public.profiles
  for select to authenticated using (user_id = auth.uid());
create policy "Staff read profiles in their org" on public.profiles
  for select to authenticated using (org_id = private.auth_org_id() and private.is_staff());

create policy "Staff read their org's audit log" on public.audit_log
  for select to authenticated using (org_id = private.auth_org_id() and private.is_staff());

-- Audit rows can never be changed or removed through the API.
revoke insert, update, delete on public.audit_log from anon, authenticated;
-- Roles and org membership are managed by admins out-of-band in the MVP.
revoke insert, update, delete on public.profiles, public.organisations from anon, authenticated;
