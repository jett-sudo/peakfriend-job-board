begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- ── Fixtures (as the migration owner, bypassing RLS) ───────────────────────
insert into public.organisations (id, name, ref_prefix) values
  ('11111111-0000-0000-0000-000000000001', 'Org A', 'PF'),
  ('22222222-0000-0000-0000-000000000002', 'Org B', 'OB');

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'staff-a@test', 'authenticated', 'authenticated'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'contractor-a@test', 'authenticated', 'authenticated'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'client-a@test', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'staff-b@test', 'authenticated', 'authenticated');

insert into public.profiles (user_id, org_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'admin'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'contractor'),
  ('aaaaaaaa-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', 'client'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000002', 'admin');

insert into public.clients (id, org_id, name) values
  ('cccccccc-0000-0000-0000-00000000000b', '22222222-0000-0000-0000-000000000002', 'Org B client');

-- Scratch table for ids between statements (rolled back with everything else).
create table public._test_ids (name text primary key, id uuid);
grant all on public._test_ids to authenticated;

-- ── Staff of org A creates a contract ──────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-0000-0000-000000000001", "role": "authenticated"}', true);

insert into public._test_ids select 'c1', public.create_contract('{
  "client": {"name": "Acme Security Pty Ltd", "abn": "12345678901"},
  "sites": [{"street": "1 Main St", "suburb": "Malvern", "postcode": "3144"},
            {"street": "2 Side St", "suburb": "Toorak", "postcode": "3142"}],
  "contract": {"title": "CCTV upgrade", "status": "active", "client_value_ex_gst": "12500.00"}
}'::jsonb);

select is((select reference from public.contracts where id = (select id from public._test_ids where name = 'c1')),
          'PF-C-0001', 'First contract gets reference PF-C-0001');
select is((select fee_pct from public.contracts where id = (select id from public._test_ids where name = 'c1')),
          15.00::numeric, 'Fee defaults to 15%');
select is((select count(*)::int from public.jobs where contract_id = (select id from public._test_ids where name = 'c1')),
          2, 'One job is created per site');
select ok((select count(*) from public.audit_log where row_id = (select id from public._test_ids where name = 'c1')) >= 1,
          'Contract creation is audited');

select throws_ok($$ select public.create_contract('{"client": {"id": "cccccccc-0000-0000-0000-00000000000b"},
                                                    "contract": {"title": "Cross-org"}}'::jsonb) $$,
                 'P0002', 'Client not found', 'Cannot attach a contract to another org''s client');

select throws_ok($$ insert into public.contracts (org_id, client_id, title)
                    values ('11111111-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-00000000000b', 'x') $$,
                 '23503', null, 'Composite FK blocks cross-org client links even on direct insert');

select throws_ok($$ insert into public.contracts (org_id, client_id, title)
                    select '22222222-0000-0000-0000-000000000002', client_id, 'x'
                    from public.contracts limit 1 $$,
                 '42501', null, 'RLS blocks writing rows into another org');

select throws_ok($$ select public.create_contract('{"client": {"name": "X"}, "contract": {"title": ""}}'::jsonb) $$,
                 '22023', null, 'A blank title is rejected');

select throws_ok($$ update public.audit_log set action = 'DELETE' $$, '42501', null, 'Audit log cannot be edited');

-- ── Contractor and client of the same org see nothing ──────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select is((select count(*)::int from public.contracts), 0, 'Contractor sees no contracts');
select is((select count(*)::int from public.clients),   0, 'Contractor sees no clients');
select is((select count(*)::int from public.sites),     0, 'Contractor sees no sites');
select throws_ok($$ select public.create_contract('{"client": {"name": "X"}, "contract": {"title": "Y"}}'::jsonb) $$,
                 '42501', null, 'Contractor cannot create contracts');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-0000-0000-000000000003", "role": "authenticated"}', true);
select is((select count(*)::int from public.contracts), 0, 'Client user sees no contracts');
select is((select count(*)::int from public.audit_log), 0, 'Client user sees no audit log');

-- ── Another org's admin sees nothing of org A ──────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select is((select count(*)::int from public.contracts), 0, 'Org B admin sees no org A contracts');
select is((select count(*)::int from public.clients), 1, 'Org B admin sees only their own client');

-- ── Import: atomic commit and idempotent re-import ─────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-0000-0000-000000000001", "role": "authenticated"}', true);

with x as (insert into public.import_batches (filename) values ('deals.csv') returning id)
insert into public._test_ids select 'b1', id from x;
insert into public.import_rows (batch_id, row_no, raw)
select (select id from public._test_ids where name = 'b1'), n, '{}'::jsonb from generate_series(1, 2) n;

-- Row 2 carries an impossible status, so the commit must fail and write nothing.
select public.stage_import((select id from public._test_ids where name = 'b1'), '{}', '{}', 'hubspot', '[
  {"row_no": 1, "action": "create", "errors": [], "mapped": {"external_id": "D1", "title": "Deal one", "status": "active",
    "client_value_ex_gst": "420.00", "client": {"name": "Import Client"}}},
  {"row_no": 2, "action": "create", "errors": [], "mapped": {"external_id": "D2", "title": "Deal two", "status": "not-a-status",
    "client": {"name": "Import Client"}}}
]'::jsonb);

select throws_ok(format('select public.commit_import(%L)', (select id from public._test_ids where name = 'b1')),
                 '22P02', null, 'A bad row fails the whole commit');
select is((select count(*)::int from public.contracts where external_source = 'hubspot'), 0,
          'Nothing was written by the failed commit');
select is((select count(*)::int from public.clients where name = 'Import Client'), 0,
          'No client was written by the failed commit');

-- Fix row 2 and mark it skipped; commit succeeds with one contract.
select public.stage_import((select id from public._test_ids where name = 'b1'), '{}', '{}', 'hubspot', '[
  {"row_no": 2, "action": "skip", "errors": [], "mapped": null}
]'::jsonb);
select is(public.commit_import((select id from public._test_ids where name = 'b1')),
          '{"created": 1, "updated": 0, "skipped": 1}'::jsonb, 'Commit creates one contract and skips one row');

-- Re-import the same deal: it updates instead of duplicating.
with x as (insert into public.import_batches (filename) values ('deals-again.csv') returning id)
insert into public._test_ids select 'b2', id from x;
insert into public.import_rows (batch_id, row_no, raw) values ((select id from public._test_ids where name = 'b2'), 1, '{}');
select public.stage_import((select id from public._test_ids where name = 'b2'), '{}', '{}', 'hubspot', '[
  {"row_no": 1, "action": "update", "errors": [], "mapped": {"external_id": "D1", "title": "Deal one (renamed)", "status": "completed",
    "client_value_ex_gst": "500.00", "client": {"name": "Import Client"}}}
]'::jsonb);
select is(public.commit_import((select id from public._test_ids where name = 'b2')),
          '{"created": 0, "updated": 1, "skipped": 0}'::jsonb, 'Re-import updates the existing contract');
select is((select count(*)::int from public.contracts where external_source = 'hubspot' and external_id = 'D1'), 1,
          'Still exactly one contract for deal D1');

select throws_ok(format('select public.commit_import(%L)', (select id from public._test_ids where name = 'b2')),
                 '55000', null, 'A committed import cannot be committed twice');

select * from finish();
rollback;
