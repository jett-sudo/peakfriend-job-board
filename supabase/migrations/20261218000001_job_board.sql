-- Job board: installers (contractors), work packages published for bidding, and bids.
--
-- Access model
--   Staff        manage installers and work packages; read submitted bids; award or decline.
--   Installers   read OPEN work packages in their org (open board) and their own bids only.
--                They never read jobs, contracts, clients or sites: a work package carries
--                its own installer-facing brief, so the client stays hidden.
--   Bids         are written only through the RPCs below, so an installer can't change a
--                bid's status, org or owner, and can't edit after the closing date.

-- ── Enums ───────────────────────────────────────────────────────────────────
create type public.contractor_status   as enum ('invited', 'active', 'suspended');
create type public.work_package_status as enum ('draft', 'open', 'closed', 'awarded', 'cancelled');
create type public.bid_status          as enum ('draft', 'submitted', 'withdrawn', 'awarded', 'declined');

-- ── Installers ──────────────────────────────────────────────────────────────
create table public.contractors (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default private.auth_org_id() references public.organisations (id),
  company_name  text not null check (length(trim(company_name)) > 0),
  contact_name  text,
  email         text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone         text,
  abn           text check (abn ~ '^\d{11}$'),
  licence_no    text,
  trades        text[] not null default '{}',
  status        public.contractor_status not null default 'invited',
  notes         text,
  created_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (org_id, id)
);
-- One sign-in email maps to one installer company (a user belongs to one org).
create unique index contractors_email_key on public.contractors (email);
create index contractors_org_status_idx on public.contractors (org_id, status);

alter table public.profiles add column contractor_id uuid;
alter table public.profiles add constraint profiles_contractor_fk
  foreign key (org_id, contractor_id) references public.contractors (org_id, id) on delete restrict;
alter table public.profiles add constraint profiles_contractor_role_check
  check (contractor_id is null or role = 'contractor');
create index profiles_contractor_idx on public.profiles (contractor_id) where contractor_id is not null;

-- The signed-in installer's company, only while it is active.
create or replace function private.auth_contractor_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select c.id
  from public.profiles p
  join public.contractors c on c.id = p.contractor_id and c.org_id = p.org_id
  where p.user_id = auth.uid() and p.role = 'contractor' and c.status = 'active'
$$;
revoke all on function private.auth_contractor_id() from public;
grant execute on function private.auth_contractor_id() to authenticated;

-- ── Work packages ──────────────────────────────────────────────────────────
alter table public.jobs add constraint jobs_org_id_key unique (org_id, id);

create table public.work_packages (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null default private.auth_org_id(),
  job_id          uuid not null,
  reference       text not null,
  title           text not null check (length(trim(title)) > 0),
  brief           text not null check (length(trim(brief)) > 0),   -- installer-facing scope brief
  suburb          text,                                            -- general location only, never the street
  state           text not null default 'VIC' check (state in ('VIC', 'NSW', 'QLD', 'SA', 'WA', 'TAS', 'ACT', 'NT')),
  trades          text[] not null default '{}',
  site_visit      text,                                            -- how to arrange an inspection
  bids_due_on     date not null,                                   -- closes 5pm Melbourne time on this day
  start_from      date,
  finish_by       date,
  status          public.work_package_status not null default 'draft',
  published_at    timestamptz,
  awarded_bid_id  uuid,
  created_by      uuid default auth.uid() references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (org_id, id),
  unique (org_id, reference),
  check (finish_by is null or start_from is null or finish_by >= start_from),
  foreign key (org_id, job_id) references public.jobs (org_id, id) on delete cascade
);
create index work_packages_org_status_idx on public.work_packages (org_id, status, bids_due_on);
create index work_packages_job_idx on public.work_packages (job_id);

create or replace function private.bids_close_at(d date)
returns timestamptz language sql stable set search_path = '' as $$
  select (d + time '17:00') at time zone 'Australia/Melbourne'
$$;
grant execute on function private.bids_close_at(date) to authenticated;

create or replace function private.work_packages_set_reference()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.reference is null or new.reference = '' then
    new.reference := private.next_reference(new.org_id, 'work_package', 'W');
  end if;
  return new;
end $$;
create trigger work_packages_reference before insert on public.work_packages
  for each row execute function private.work_packages_set_reference();

-- ── Bids ───────────────────────────────────────────────────────────────────
create table public.bids (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null,
  work_package_id   uuid not null,
  contractor_id     uuid not null,
  status            public.bid_status not null default 'draft',
  -- Scope
  inclusions        text,
  exclusions        text,
  assumptions       text,
  -- Plan
  methodology       text,
  plan              jsonb not null default '[]' check (jsonb_typeof(plan) = 'array'),  -- [{"title","detail","days"}]
  crew_size         integer check (crew_size between 1 and 200),
  start_date        date,
  duration_days     integer check (duration_days between 1 and 3650),
  -- Price (ex GST)
  labour_ex_gst     numeric(12, 2) check (labour_ex_gst >= 0),
  materials_ex_gst  numeric(12, 2) check (materials_ex_gst >= 0),
  other_ex_gst      numeric(12, 2) check (other_ex_gst >= 0),
  total_ex_gst      numeric(12, 2) generated always as
                      (coalesce(labour_ex_gst, 0) + coalesce(materials_ex_gst, 0) + coalesce(other_ex_gst, 0)) stored,
  validity_days     integer not null default 30 check (validity_days between 1 and 365),
  submitted_at      timestamptz,
  decided_at        timestamptz,
  decision_note     text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (org_id, id),
  unique (work_package_id, contractor_id),
  foreign key (org_id, work_package_id) references public.work_packages (org_id, id) on delete cascade,
  foreign key (org_id, contractor_id)   references public.contractors (org_id, id) on delete restrict
);
create index bids_contractor_idx on public.bids (contractor_id, status);

alter table public.work_packages add constraint work_packages_awarded_bid_fk
  foreign key (org_id, awarded_bid_id) references public.bids (org_id, id) on delete set null (awarded_bid_id);

-- Used by the work_packages policy; definer so it doesn't depend on the bids policy.
create or replace function private.has_own_bid(p_work_package uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bids
                 where work_package_id = p_work_package and contractor_id = private.auth_contractor_id())
$$;
revoke all on function private.has_own_bid(uuid) from public;
grant execute on function private.has_own_bid(uuid) to authenticated;

-- ── Triggers ───────────────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['contractors', 'work_packages', 'bids'] loop
    execute format('create trigger %I before update on public.%I for each row execute function private.set_updated_at()',
                   t || '_updated_at', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.audit()',
                   t || '_audit', t);
  end loop;
end $$;

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table public.contractors   enable row level security;
alter table public.work_packages enable row level security;
alter table public.bids          enable row level security;

create policy "Staff manage their org's installers" on public.contractors
  for all to authenticated
  using (org_id = private.auth_org_id() and private.is_staff())
  with check (org_id = private.auth_org_id() and private.is_staff());
create policy "Installers read their own company" on public.contractors
  for select to authenticated
  using (id = private.auth_contractor_id());

create policy "Staff manage their org's work packages" on public.work_packages
  for all to authenticated
  using (org_id = private.auth_org_id() and private.is_staff())
  with check (org_id = private.auth_org_id() and private.is_staff());
create policy "Installers read open work packages and ones they bid on" on public.work_packages
  for select to authenticated
  using (
    org_id = private.auth_org_id()
    and private.auth_contractor_id() is not null
    and (status = 'open' or (status in ('closed', 'awarded') and private.has_own_bid(id)))
  );

-- Drafts stay private to the installer until they submit.
create policy "Staff read submitted bids in their org" on public.bids
  for select to authenticated
  using (org_id = private.auth_org_id() and private.is_staff() and status <> 'draft');
create policy "Installers read their own bids" on public.bids
  for select to authenticated
  using (contractor_id = private.auth_contractor_id());

-- ── Grants (explicit: new projects don't expose public tables by default) ───
grant usage on schema public to anon, authenticated, service_role;
grant select on public.organisations, public.profiles, public.audit_log to authenticated;
grant select, insert, update, delete on
  public.clients, public.client_contacts, public.sites, public.contracts, public.jobs,
  public.documents, public.import_templates, public.import_batches, public.import_rows,
  public.contractors, public.work_packages
  to authenticated;
grant usage, select on all sequences in schema public to authenticated;
-- Bids are read-only through the API; every write goes through the RPCs below.
revoke insert, update, delete on public.bids from anon, authenticated;
grant select on public.bids to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- ── claim_contractor_invite ────────────────────────────────────────────────
-- Called after sign-in. If the user's confirmed email matches an invited
-- installer, link the account to that company. Safe to call every sign-in.
create or replace function public.claim_contractor_invite()
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_c     public.contractors;
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where user_id = v_uid) then
    return (select contractor_id from public.profiles where user_id = v_uid);
  end if;

  select lower(email) into v_email from auth.users
  where id = v_uid and email_confirmed_at is not null;
  if v_email is null then return null; end if;

  select * into v_c from public.contractors where email = v_email and status <> 'suspended';
  if v_c.id is null then return null; end if;

  insert into public.profiles (user_id, org_id, role, full_name, contractor_id)
  values (v_uid, v_c.org_id, 'contractor', v_c.contact_name, v_c.id);
  update public.contractors set status = 'active' where id = v_c.id and status = 'invited';
  return v_c.id;
end $$;

-- ── publish / close a work package (staff; RLS applies) ────────────────────
create or replace function public.set_work_package_status(p_id uuid, p_status public.work_package_status)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_org uuid := private.require_staff();
  v_wp  public.work_packages;
begin
  select * into v_wp from public.work_packages where id = p_id and org_id = v_org for update;
  if v_wp.id is null then raise exception 'Job listing not found' using errcode = 'P0002'; end if;
  if v_wp.status = 'awarded' then
    raise exception 'This job has been awarded and can’t be changed' using errcode = '55000';
  end if;

  if p_status = 'open' then
    if private.bids_close_at(v_wp.bids_due_on) <= now() then
      raise exception 'Set a closing date in the future before publishing' using errcode = '22023';
    end if;
    update public.work_packages set status = 'open', published_at = coalesce(published_at, now()) where id = p_id;
    update public.jobs set status = 'out_to_bid' where id = v_wp.job_id and status in ('not_started', 'scoping');
  elsif p_status in ('draft', 'closed', 'cancelled') then
    if p_status = 'draft' and exists (select 1 from public.bids where work_package_id = p_id) then
      raise exception 'Installers have already started bids. Close the listing instead.' using errcode = '55000';
    end if;
    update public.work_packages set status = p_status where id = p_id;
  else
    raise exception 'Award a bid to mark a job as awarded' using errcode = '22023';
  end if;
end $$;

-- ── save_bid ───────────────────────────────────────────────────────────────
-- Installer saves a draft or submits. One bid per installer per work package.
-- p_bid: {"inclusions","exclusions","assumptions","methodology",
--         "plan":[{"title","detail","days"}],"crew_size","start_date",
--         "labour_ex_gst","materials_ex_gst","other_ex_gst","validity_days"}
create or replace function public.save_bid(p_work_package uuid, p_bid jsonb, p_submit boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_contractor uuid := private.auth_contractor_id();
  v_org        uuid := private.auth_org_id();
  v_wp         public.work_packages;
  v_bid        public.bids;
  v_plan       jsonb := coalesce(p_bid -> 'plan', '[]'::jsonb);
  v_days       integer;
  v_id         uuid;
begin
  if v_contractor is null then
    raise exception 'Only approved installers can bid' using errcode = '42501';
  end if;

  select * into v_wp from public.work_packages where id = p_work_package and org_id = v_org;
  if v_wp.id is null then raise exception 'Job not found' using errcode = 'P0002'; end if;
  if v_wp.status <> 'open' or private.bids_close_at(v_wp.bids_due_on) <= now() then
    raise exception 'Bidding has closed for this job' using errcode = '55000';
  end if;

  select * into v_bid from public.bids
  where work_package_id = p_work_package and contractor_id = v_contractor for update;
  if v_bid.status in ('awarded', 'declined') then
    raise exception 'A decision has been made on this bid' using errcode = '55000';
  end if;

  if jsonb_typeof(v_plan) <> 'array' or jsonb_array_length(v_plan) > 30 then
    raise exception 'The plan must be a list of up to 30 stages' using errcode = '22023';
  end if;
  select nullif(coalesce(sum((s ->> 'days')::integer), 0), 0) into v_days from jsonb_array_elements(v_plan) s;

  if p_submit then
    if coalesce(trim(p_bid ->> 'inclusions'), '') = '' then
      raise exception 'Describe what your scope includes' using errcode = '22023';
    end if;
    if jsonb_array_length(v_plan) = 0 or v_days is null then
      raise exception 'Add at least one stage with a duration to your plan' using errcode = '22023';
    end if;
    if nullif(p_bid ->> 'start_date', '') is null then
      raise exception 'Say when you can start' using errcode = '22023';
    end if;
    if coalesce((p_bid ->> 'labour_ex_gst')::numeric, 0) + coalesce((p_bid ->> 'materials_ex_gst')::numeric, 0)
       + coalesce((p_bid ->> 'other_ex_gst')::numeric, 0) <= 0 then
      raise exception 'Enter your price' using errcode = '22023';
    end if;
  end if;

  insert into public.bids as b (org_id, work_package_id, contractor_id, status, inclusions, exclusions, assumptions,
                                methodology, plan, crew_size, start_date, duration_days, labour_ex_gst,
                                materials_ex_gst, other_ex_gst, validity_days, submitted_at)
  values (v_org, p_work_package, v_contractor,
          case when p_submit then 'submitted' else 'draft' end::public.bid_status,
          nullif(trim(p_bid ->> 'inclusions'), ''), nullif(trim(p_bid ->> 'exclusions'), ''),
          nullif(trim(p_bid ->> 'assumptions'), ''), nullif(trim(p_bid ->> 'methodology'), ''),
          v_plan, (p_bid ->> 'crew_size')::integer, nullif(p_bid ->> 'start_date', '')::date, v_days,
          (p_bid ->> 'labour_ex_gst')::numeric, (p_bid ->> 'materials_ex_gst')::numeric,
          (p_bid ->> 'other_ex_gst')::numeric, coalesce((p_bid ->> 'validity_days')::integer, 30),
          case when p_submit then now() end)
  on conflict (work_package_id, contractor_id) do update
  set status = case when p_submit then 'submitted'
                    when b.status = 'submitted' then 'submitted'   -- saving edits never un-submits
                    else 'draft' end::public.bid_status,
      inclusions = excluded.inclusions, exclusions = excluded.exclusions, assumptions = excluded.assumptions,
      methodology = excluded.methodology, plan = excluded.plan, crew_size = excluded.crew_size,
      start_date = excluded.start_date, duration_days = excluded.duration_days,
      labour_ex_gst = excluded.labour_ex_gst, materials_ex_gst = excluded.materials_ex_gst,
      other_ex_gst = excluded.other_ex_gst, validity_days = excluded.validity_days,
      submitted_at = case when p_submit then now() else b.submitted_at end
  returning b.id into v_id;
  return v_id;
end $$;

-- ── withdraw_bid ───────────────────────────────────────────────────────────
create or replace function public.withdraw_bid(p_bid uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_contractor uuid := private.auth_contractor_id();
begin
  if v_contractor is null then
    raise exception 'Only approved installers can withdraw a bid' using errcode = '42501';
  end if;
  update public.bids set status = 'withdrawn'
  where id = p_bid and contractor_id = v_contractor and status in ('draft', 'submitted');
  if not found then raise exception 'This bid can’t be withdrawn' using errcode = '55000'; end if;
end $$;

-- ── award_bid ──────────────────────────────────────────────────────────────
-- One transaction: the winner is awarded, every other submitted bid is declined,
-- the listing closes as awarded and the job moves to "awarded".
create or replace function public.award_bid(p_bid uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := private.require_staff();
  v_bid public.bids;
  v_wp  public.work_packages;
begin
  select * into v_bid from public.bids where id = p_bid and org_id = v_org for update;
  if v_bid.id is null then raise exception 'Bid not found' using errcode = 'P0002'; end if;
  if v_bid.status <> 'submitted' then
    raise exception 'Only a submitted bid can be awarded' using errcode = '55000';
  end if;
  select * into v_wp from public.work_packages where id = v_bid.work_package_id for update;
  if v_wp.status not in ('open', 'closed') then
    raise exception 'This job is not open for award' using errcode = '55000';
  end if;

  update public.bids set status = 'awarded', decided_at = now(), decision_note = nullif(trim(p_note), '')
  where id = p_bid;
  update public.bids set status = 'declined', decided_at = now()
  where work_package_id = v_wp.id and id <> p_bid and status = 'submitted';
  update public.work_packages set status = 'awarded', awarded_bid_id = p_bid where id = v_wp.id;
  update public.jobs set status = 'awarded' where id = v_wp.job_id and status in ('not_started', 'scoping', 'out_to_bid');
end $$;

-- ── decline_bid ────────────────────────────────────────────────────────────
create or replace function public.decline_bid(p_bid uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := private.require_staff();
begin
  update public.bids set status = 'declined', decided_at = now(), decision_note = nullif(trim(p_note), '')
  where id = p_bid and org_id = v_org and status = 'submitted';
  if not found then raise exception 'Only a submitted bid can be declined' using errcode = '55000'; end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.claim_contractor_invite()',
    'public.set_work_package_status(uuid, public.work_package_status)',
    'public.save_bid(uuid, jsonb, boolean)',
    'public.withdraw_bid(uuid)',
    'public.award_bid(uuid, text)',
    'public.decline_bid(uuid, text)',
    'public.create_contract(jsonb)',
    'public.stage_import(uuid, jsonb, jsonb, text, jsonb)',
    'public.commit_import(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
