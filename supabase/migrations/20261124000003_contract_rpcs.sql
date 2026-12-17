-- Transactional write paths. All functions are SECURITY INVOKER, so RLS still
-- applies: a non-staff caller cannot write anything even by calling these.
-- The app validates payloads with Zod first; these checks are the last line.

create or replace function private.require_staff()
returns uuid language plpgsql stable set search_path = '' as $$
declare v_org uuid := private.auth_org_id();
begin
  if v_org is null or not private.is_staff() then
    raise exception 'Only your team can create or import contracts' using errcode = '42501';
  end if;
  return v_org;
end $$;
grant execute on function private.require_staff() to authenticated;

-- ── create_contract ────────────────────────────────────────────────────────
-- payload:
-- {
--   "client":   {"id": uuid} | {"name","type","abn","email","phone"},
--   "contacts": [{"name","email","phone","role"}],            -- only for a new client
--   "sites":    [{"id": uuid} | {"label","street","suburb","state","postcode","access_notes"}],
--   "contract": {"title","status","client_value_ex_gst","fee_pct","start_date","target_date","notes"},
--   "jobs":     [{"title","site_index","scope_summary","trades":[...],"target_date"}]
-- }
create or replace function public.create_contract(payload jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_org       uuid := private.require_staff();
  v_client_id uuid;
  v_contract  uuid;
  v_site_ids  uuid[] := '{}';
  v_site      jsonb;
  v_site_id   uuid;
  v_job       jsonb;
  v_idx       integer;
  c           jsonb := payload -> 'contract';
begin
  if c is null or coalesce(trim(c ->> 'title'), '') = '' then
    raise exception 'A contract title is required' using errcode = '22023';
  end if;

  -- Client: existing or new
  if payload -> 'client' ? 'id' then
    select id into v_client_id from public.clients
    where id = (payload -> 'client' ->> 'id')::uuid and org_id = v_org;
    if v_client_id is null then
      raise exception 'Client not found' using errcode = 'P0002';
    end if;
  else
    insert into public.clients (org_id, name, type, abn, email, phone)
    values (v_org,
            trim(payload -> 'client' ->> 'name'),
            coalesce((payload -> 'client' ->> 'type')::public.client_type, 'commercial'),
            nullif(payload -> 'client' ->> 'abn', ''),
            nullif(lower(payload -> 'client' ->> 'email'), ''),
            nullif(payload -> 'client' ->> 'phone', ''))
    returning id into v_client_id;

    insert into public.client_contacts (org_id, client_id, name, email, phone, role)
    select v_org, v_client_id, trim(x ->> 'name'), nullif(lower(x ->> 'email'), ''),
           nullif(x ->> 'phone', ''), nullif(x ->> 'role', '')
    from jsonb_array_elements(coalesce(payload -> 'contacts', '[]')) x
    where coalesce(trim(x ->> 'name'), '') <> '';
  end if;

  -- Sites: existing (must belong to this client) or new
  for v_site in select * from jsonb_array_elements(coalesce(payload -> 'sites', '[]')) loop
    if v_site ? 'id' then
      select id into v_site_id from public.sites
      where id = (v_site ->> 'id')::uuid and client_id = v_client_id;
      if v_site_id is null then
        raise exception 'Site does not belong to this client' using errcode = '23514';
      end if;
    else
      insert into public.sites (org_id, client_id, label, street, suburb, state, postcode, access_notes)
      values (v_org, v_client_id, nullif(v_site ->> 'label', ''), trim(v_site ->> 'street'),
              trim(v_site ->> 'suburb'), coalesce(nullif(v_site ->> 'state', ''), 'VIC'),
              nullif(v_site ->> 'postcode', ''), nullif(v_site ->> 'access_notes', ''))
      returning id into v_site_id;
    end if;
    v_site_ids := v_site_ids || v_site_id;
  end loop;

  insert into public.contracts (org_id, client_id, title, status, client_value_ex_gst, fee_pct,
                                start_date, target_date, notes, source)
  values (v_org, v_client_id, trim(c ->> 'title'),
          coalesce((c ->> 'status')::public.contract_status, 'draft'),
          (c ->> 'client_value_ex_gst')::numeric,
          coalesce((c ->> 'fee_pct')::numeric, 15.00),
          (c ->> 'start_date')::date, (c ->> 'target_date')::date,
          nullif(c ->> 'notes', ''), 'manual')
  returning id into v_contract;

  -- Jobs: as given, or one per site, or one for the whole contract
  if jsonb_array_length(coalesce(payload -> 'jobs', '[]')) > 0 then
    for v_job in select * from jsonb_array_elements(payload -> 'jobs') loop
      v_idx := (v_job ->> 'site_index')::integer;
      insert into public.jobs (org_id, contract_id, site_id, title, scope_summary, trades, target_date)
      values (v_org, v_contract,
              case when v_idx is not null then v_site_ids[v_idx + 1] end,
              trim(v_job ->> 'title'), nullif(v_job ->> 'scope_summary', ''),
              coalesce(array(select jsonb_array_elements_text(v_job -> 'trades')), '{}'),
              (v_job ->> 'target_date')::date);
    end loop;
  elsif array_length(v_site_ids, 1) > 0 then
    insert into public.jobs (org_id, contract_id, site_id, title)
    select v_org, v_contract, s.id, trim(c ->> 'title') || ' — ' || coalesce(s.label, s.street)
    from unnest(v_site_ids) with ordinality u(id, n)
    join public.sites s on s.id = u.id
    order by u.n;
  else
    insert into public.jobs (org_id, contract_id, title) values (v_org, v_contract, trim(c ->> 'title'));
  end if;

  return v_contract;
end $$;

revoke all on function public.create_contract(jsonb) from public, anon;
grant execute on function public.create_contract(jsonb) to authenticated;

-- ── stage_import ───────────────────────────────────────────────────────────
-- Saves the mapping and each row's mapped values, errors and action, then
-- marks the batch validated. rows: [{"row_no", "mapped", "errors", "action"}]
create or replace function public.stage_import(p_batch uuid, p_mapping jsonb, p_stage_map jsonb, p_external_source text, p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_org    uuid := private.require_staff();
  v_status public.import_status;
  v_counts jsonb;
begin
  select status into v_status from public.import_batches
  where id = p_batch and org_id = v_org for update;
  if v_status is null then raise exception 'Import not found' using errcode = 'P0002'; end if;
  if v_status = 'committed' then raise exception 'This import has already been committed' using errcode = '55000'; end if;

  update public.import_rows r
  set mapped = x.mapped, errors = coalesce(x.errors, '[]'), action = x.action
  from jsonb_to_recordset(p_rows) as x(row_no integer, mapped jsonb, errors jsonb, action public.import_action)
  where r.batch_id = p_batch and r.row_no = x.row_no;

  select jsonb_build_object(
    'create', count(*) filter (where action = 'create' and errors = '[]'),
    'update', count(*) filter (where action = 'update' and errors = '[]'),
    'skip',   count(*) filter (where action = 'skip'),
    'error',  count(*) filter (where action <> 'skip' and errors <> '[]'),
    'total',  count(*))
  into v_counts
  from public.import_rows where batch_id = p_batch;

  update public.import_batches
  set mapping = p_mapping, stage_map = p_stage_map, status = 'validated', counts = v_counts, error = null,
      external_source = coalesce(nullif(trim(p_external_source), ''), 'csv'),
      source = case when p_external_source = 'hubspot' then 'hubspot'::public.record_source else source end
  where id = p_batch;

  return v_counts;
end $$;

revoke all on function public.stage_import(uuid, jsonb, jsonb, text, jsonb) from public, anon;
grant execute on function public.stage_import(uuid, jsonb, jsonb, text, jsonb) to authenticated;

-- ── commit_import ──────────────────────────────────────────────────────────
-- One transaction: any failure rolls back every row. Rows with errors are
-- left out. Contracts upsert on (org, external_source, external_id).
-- mapped: {"external_id","title","status","client_value_ex_gst","start_date",
--          "target_date","notes","client":{"match_id","name","email","phone","abn","type"},
--          "contact_name"}
create or replace function public.commit_import(p_batch uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_org      uuid := private.require_staff();
  v_batch    public.import_batches;
  v_src      text;
  r          record;
  m          jsonb;
  v_client   uuid;
  v_contract uuid;
  v_existing uuid;
  v_key      text;
  v_new_clients jsonb := '{}';   -- name key -> client id, so one new client per batch
  n_create   integer := 0;
  n_update   integer := 0;
  n_skip     integer := 0;
begin
  select * into v_batch from public.import_batches
  where id = p_batch and org_id = v_org for update;
  if v_batch.id is null then raise exception 'Import not found' using errcode = 'P0002'; end if;
  if v_batch.status <> 'validated' then
    raise exception 'Import must be validated before it is committed (status: %)', v_batch.status
      using errcode = '55000';
  end if;
  v_src := v_batch.external_source;

  for r in
    select * from public.import_rows
    where batch_id = p_batch order by row_no
  loop
    if r.action is null or r.action = 'skip' or r.errors <> '[]' then
      n_skip := n_skip + 1;
      continue;
    end if;
    m := r.mapped;

    -- Client: matched, already created in this batch, or new
    v_client := nullif(m -> 'client' ->> 'match_id', '')::uuid;
    if v_client is not null then
      perform 1 from public.clients where id = v_client and org_id = v_org;
      if not found then raise exception 'Row %: matched client no longer exists', r.row_no; end if;
    else
      v_key := lower(trim(m -> 'client' ->> 'name'));
      v_client := (v_new_clients ->> v_key)::uuid;
      if v_client is null then
        insert into public.clients (org_id, name, type, abn, email, phone)
        values (v_org, trim(m -> 'client' ->> 'name'),
                coalesce(nullif(m -> 'client' ->> 'type', '')::public.client_type, 'commercial'),
                nullif(m -> 'client' ->> 'abn', ''),
                nullif(lower(m -> 'client' ->> 'email'), ''),
                nullif(m -> 'client' ->> 'phone', ''))
        returning id into v_client;
        v_new_clients := v_new_clients || jsonb_build_object(v_key, v_client);
        if coalesce(trim(m ->> 'contact_name'), '') <> '' then
          insert into public.client_contacts (org_id, client_id, name, email)
          values (v_org, v_client, trim(m ->> 'contact_name'), nullif(lower(m -> 'client' ->> 'email'), ''));
        end if;
      end if;
    end if;

    select id into v_existing from public.contracts
    where org_id = v_org and external_source = v_src and external_id = m ->> 'external_id';

    if v_existing is null then
      insert into public.contracts (org_id, client_id, title, status, client_value_ex_gst,
                                    start_date, target_date, notes, source, external_source, external_id)
      values (v_org, v_client, trim(m ->> 'title'), (m ->> 'status')::public.contract_status,
              (m ->> 'client_value_ex_gst')::numeric, (m ->> 'start_date')::date,
              (m ->> 'target_date')::date, nullif(m ->> 'notes', ''), v_batch.source,
              v_src, m ->> 'external_id')
      returning id into v_contract;
      insert into public.jobs (org_id, contract_id, title) values (v_org, v_contract, trim(m ->> 'title'));
      n_create := n_create + 1;
    else
      -- Re-import refreshes the imported fields only; fee and anything set in the app stay.
      update public.contracts
      set title = trim(m ->> 'title'),
          status = (m ->> 'status')::public.contract_status,
          client_value_ex_gst = (m ->> 'client_value_ex_gst')::numeric,
          start_date = (m ->> 'start_date')::date,
          target_date = (m ->> 'target_date')::date
      where id = v_existing
      returning id into v_contract;
      n_update := n_update + 1;
    end if;

    update public.import_rows set contract_id = v_contract where id = r.id;
  end loop;

  update public.import_batches
  set status = 'committed', committed_at = now(),
      counts = counts || jsonb_build_object('created', n_create, 'updated', n_update, 'skipped', n_skip)
  where id = p_batch;

  return jsonb_build_object('created', n_create, 'updated', n_update, 'skipped', n_skip);
end $$;

revoke all on function public.commit_import(uuid) from public, anon;
grant execute on function public.commit_import(uuid) to authenticated;
