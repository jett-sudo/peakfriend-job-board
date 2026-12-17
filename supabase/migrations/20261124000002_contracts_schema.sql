-- Business tables: clients, contacts, sites, contracts, jobs, documents, imports.
-- Every table carries org_id. Composite foreign keys (org_id, id) make it
-- impossible to link a record to another organisation's record.

-- ── Clients ────────────────────────────────────────────────────────────────
create table public.clients (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null default private.auth_org_id() references public.organisations (id),
  name             text not null check (length(trim(name)) > 0),
  type             public.client_type not null default 'commercial',
  abn              text check (abn ~ '^\d{11}$'),
  email            text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone            text,
  notes            text,
  external_source  text,
  external_id      text,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (org_id, id),
  unique (org_id, external_source, external_id)
);
create index clients_org_name_idx  on public.clients (org_id, lower(name));
create index clients_org_abn_idx   on public.clients (org_id, abn) where abn is not null;
create index clients_org_email_idx on public.clients (org_id, lower(email)) where email is not null;

create table public.client_contacts (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default private.auth_org_id(),
  client_id   uuid not null,
  name        text not null check (length(trim(name)) > 0),
  email       text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone       text,
  role        text,
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  foreign key (org_id, client_id) references public.clients (org_id, id) on delete cascade
);
create index client_contacts_client_idx on public.client_contacts (client_id);

-- ── Sites ──────────────────────────────────────────────────────────────────
create table public.sites (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default private.auth_org_id(),
  client_id     uuid not null,
  label         text,
  street        text not null check (length(trim(street)) > 0),
  suburb        text not null check (length(trim(suburb)) > 0),
  state         text not null default 'VIC' check (state in ('VIC', 'NSW', 'QLD', 'SA', 'WA', 'TAS', 'ACT', 'NT')),
  postcode      text check (postcode ~ '^\d{4}$'),
  access_notes  text,
  created_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, client_id) references public.clients (org_id, id) on delete restrict
);
create index sites_client_idx on public.sites (client_id);

-- ── Contracts ──────────────────────────────────────────────────────────────
create table public.contracts (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null default private.auth_org_id(),
  reference            text not null,
  client_id            uuid not null,
  title                text not null check (length(trim(title)) > 0),
  status               public.contract_status not null default 'draft',
  client_value_ex_gst  numeric(12, 2) check (client_value_ex_gst >= 0),
  fee_pct              numeric(5, 2) not null default 15.00 check (fee_pct between 0 and 100),
  start_date           date,
  target_date          date,
  notes                text,
  source               public.record_source not null default 'manual',
  external_source      text,
  external_id          text,
  created_by           uuid default auth.uid() references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (org_id, id),
  unique (org_id, reference),
  unique (org_id, external_source, external_id),
  check (target_date is null or start_date is null or target_date >= start_date),
  check ((external_source is null) = (external_id is null)),
  foreign key (org_id, client_id) references public.clients (org_id, id) on delete restrict
);
create index contracts_org_status_idx on public.contracts (org_id, status);
create index contracts_client_idx     on public.contracts (client_id);

-- Per-org running numbers for human-readable references (PF-C-0001).
create table private.org_counters (
  org_id  uuid not null references public.organisations (id) on delete cascade,
  name    text not null,
  value   integer not null default 0,
  primary key (org_id, name)
);

create or replace function private.next_reference(p_org uuid, p_kind text, p_letter text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  n integer;
  prefix text;
begin
  insert into private.org_counters (org_id, name, value) values (p_org, p_kind, 1)
  on conflict (org_id, name) do update set value = private.org_counters.value + 1
  returning value into n;
  select ref_prefix into prefix from public.organisations where id = p_org;
  return prefix || '-' || p_letter || '-' || lpad(n::text, 4, '0');
end $$;
revoke all on function private.next_reference(uuid, text, text) from public;

create or replace function private.contracts_set_reference()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.reference is null or new.reference = '' then
    new.reference := private.next_reference(new.org_id, 'contract', 'C');
  end if;
  return new;
end $$;

-- ── Jobs ───────────────────────────────────────────────────────────────────
create table public.jobs (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null default private.auth_org_id(),
  contract_id    uuid not null,
  site_id        uuid,
  title          text not null check (length(trim(title)) > 0),
  scope_summary  text,
  trades         text[] not null default '{}',
  status         public.job_status not null default 'not_started',
  target_date    date,
  created_by     uuid default auth.uid() references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (org_id, contract_id) references public.contracts (org_id, id) on delete cascade,
  foreign key (org_id, site_id)     references public.sites (org_id, id) on delete restrict
);
create index jobs_contract_idx on public.jobs (contract_id);

-- A job's site must belong to the same client as its contract.
create or replace function private.jobs_check_site()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.site_id is not null and not exists (
    select 1
    from public.sites s
    join public.contracts c on c.client_id = s.client_id
    where s.id = new.site_id and c.id = new.contract_id
  ) then
    raise exception 'Site % does not belong to the client of contract %', new.site_id, new.contract_id
      using errcode = '23514';
  end if;
  return new;
end $$;

-- ── Documents ──────────────────────────────────────────────────────────────
create table public.documents (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default private.auth_org_id() references public.organisations (id),
  owner_type    text not null check (owner_type in ('client', 'site', 'contract', 'job')),
  owner_id      uuid not null,
  storage_path  text not null unique,
  file_name     text not null,
  kind          text,
  size_bytes    bigint check (size_bytes >= 0),
  uploaded_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index documents_owner_idx on public.documents (owner_type, owner_id);

-- ── Imports ────────────────────────────────────────────────────────────────
create table public.import_templates (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid references public.organisations (id),  -- null = built-in template
  name        text not null,
  mapping     jsonb not null default '{}',
  stage_map   jsonb not null default '{}',
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.import_batches (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default private.auth_org_id() references public.organisations (id),
  filename      text not null,
  storage_path  text,
  source        public.record_source not null default 'csv',
  external_source text not null default 'csv',  -- id namespace: 'hubspot' for HubSpot exports
  template_id   uuid references public.import_templates (id) on delete set null,
  headers       text[] not null default '{}',
  mapping       jsonb not null default '{}',
  stage_map     jsonb not null default '{}',
  status        public.import_status not null default 'uploaded',
  counts        jsonb not null default '{}',
  error         text,
  created_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  committed_at  timestamptz,
  unique (org_id, id)
);

create table public.import_rows (
  id           bigint generated always as identity primary key,
  org_id       uuid not null default private.auth_org_id(),
  batch_id     uuid not null,
  row_no       integer not null check (row_no > 0),
  raw          jsonb not null,
  mapped       jsonb,
  errors       jsonb not null default '[]',
  action       public.import_action,
  contract_id  uuid references public.contracts (id) on delete set null,
  unique (batch_id, row_no),
  foreign key (org_id, batch_id) references public.import_batches (org_id, id) on delete cascade
);

-- ── Triggers ───────────────────────────────────────────────────────────────
create trigger contracts_reference before insert on public.contracts
  for each row execute function private.contracts_set_reference();
create trigger jobs_site_check before insert or update of site_id, contract_id on public.jobs
  for each row execute function private.jobs_check_site();

do $$
declare t text;
begin
  foreach t in array array['clients', 'client_contacts', 'sites', 'contracts', 'jobs',
                           'documents', 'import_templates', 'import_batches'] loop
    execute format('create trigger %I before update on public.%I for each row execute function private.set_updated_at()',
                   t || '_updated_at', t);
  end loop;
  foreach t in array array['clients', 'client_contacts', 'sites', 'contracts', 'jobs', 'documents'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.audit()',
                   t || '_audit', t);
  end loop;
end $$;

-- ── RLS: staff of the same org only. Contractors and clients get nothing yet. ──
do $$
declare t text;
begin
  foreach t in array array['clients', 'client_contacts', 'sites', 'contracts', 'jobs',
                           'documents', 'import_batches', 'import_rows'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy "Staff manage their org's rows" on public.%I
                      for all to authenticated
                      using (org_id = private.auth_org_id() and private.is_staff())
                      with check (org_id = private.auth_org_id() and private.is_staff())$p$, t);
  end loop;
end $$;

alter table public.import_templates enable row level security;
create policy "Staff read built-in and org templates" on public.import_templates
  for select to authenticated
  using ((org_id is null or org_id = private.auth_org_id()) and private.is_staff());
create policy "Staff manage org templates" on public.import_templates
  for all to authenticated
  using (org_id = private.auth_org_id() and private.is_staff())
  with check (org_id = private.auth_org_id() and private.is_staff());

-- Built-in template for a HubSpot "Deals" export.
insert into public.import_templates (org_id, name, mapping, stage_map) values (
  null,
  'HubSpot deals export',
  '{
    "external_id":         ["Record ID", "Deal ID", "Record ID - Deal"],
    "title":               ["Deal Name"],
    "client_value_ex_gst": ["Amount", "Amount in company currency"],
    "stage":               ["Deal Stage"],
    "pipeline":            ["Pipeline"],
    "start_date":          ["Create Date"],
    "target_date":         ["Close Date"],
    "client_name":         ["Associated Company", "Associated Company (Primary)", "Company name"],
    "contact_name":        ["Associated Contact", "Contact name"],
    "client_email":        ["Associated Contact Email", "Email"],
    "notes":               ["Deal Description", "Description"]
  }',
  '{}'
);
