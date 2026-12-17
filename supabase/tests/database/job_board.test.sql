begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

-- ── Fixtures (as the migration owner, bypassing RLS) ───────────────────────
insert into public.organisations (id, name, ref_prefix) values
  ('11111111-0000-0000-0000-000000000001', 'Org A', 'PF'),
  ('22222222-0000-0000-0000-000000000002', 'Org B', 'OB');

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'staff-a@example.test',     'authenticated', 'authenticated', now()),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'alpha@example.test',       'authenticated', 'authenticated', now()),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'bravo@example.test',       'authenticated', 'authenticated', now()),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'invited@example.test',     'authenticated', 'authenticated', now()),
  ('aaaaaaaa-0000-0000-0000-000000000005', 'stranger@example.test',    'authenticated', 'authenticated', now()),
  ('aaaaaaaa-0000-0000-0000-000000000006', 'unconfirmed@example.test', 'authenticated', 'authenticated', null),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'org-b@example.test',       'authenticated', 'authenticated', now());

insert into public.contractors (id, org_id, company_name, email, status) values
  ('dddddddd-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Alpha Installs', 'alpha@example.test', 'active'),
  ('dddddddd-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'Bravo Security', 'bravo@example.test', 'active'),
  ('dddddddd-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', 'Invited Co', 'invited@example.test', 'invited'),
  ('dddddddd-0000-0000-0000-000000000004', '11111111-0000-0000-0000-000000000001', 'Unconfirmed Co', 'unconfirmed@example.test', 'invited'),
  ('dddddddd-0000-0000-0000-00000000000b', '22222222-0000-0000-0000-000000000002', 'Org B Installs', 'org-b@example.test', 'active');

insert into public.profiles (user_id, org_id, role, contractor_id) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'admin', null),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'contractor', 'dddddddd-0000-0000-0000-000000000001'),
  ('aaaaaaaa-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', 'contractor', 'dddddddd-0000-0000-0000-000000000002'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000002', 'contractor', 'dddddddd-0000-0000-0000-00000000000b');

insert into public.clients (id, org_id, name) values
  ('cccccccc-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Secret Client Pty Ltd');
insert into public.contracts (id, org_id, client_id, title, status) values
  ('eeeeeeee-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'CCTV upgrade', 'active');
insert into public.jobs (id, org_id, contract_id, title) values
  ('ffffffff-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 'CCTV upgrade');

insert into public.work_packages (id, org_id, job_id, title, brief, bids_due_on, status) values
  ('99999999-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-000000000001', 'Open job',    'Brief', current_date + 7, 'open'),
  ('99999999-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-000000000001', 'Draft job',   'Brief', current_date + 7, 'draft'),
  ('99999999-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-000000000001', 'Overdue job', 'Brief', current_date - 1, 'open');

select is((select reference from public.work_packages where id = '99999999-0000-0000-0000-000000000001'),
          'PF-W-0001', 'First listing gets reference PF-W-0001');

-- Helpers live in public for the length of this transaction so the authenticated role can call them.
create function public._t_as_user(p_uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;
create function public._t_bid(p_labour text) returns jsonb language sql as $$
  select jsonb_build_object('inclusions', 'Supply and install', 'start_date', (current_date + 30)::text, 'crew_size', 2,
                            'plan', '[{"title": "Install", "days": 3}, {"title": "Commission", "days": 1}]'::jsonb,
                            'labour_ex_gst', p_labour, 'materials_ex_gst', '1000.00');
$$;

-- ── Installer Alpha: sees the board, nothing behind it ─────────────────────
set local role authenticated;
select public._t_as_user('aaaaaaaa-0000-0000-0000-000000000002');

select is((select count(*)::int from public.work_packages), 2, 'Installer sees open listings only, not drafts');
select is((select count(*)::int from public.clients), 0, 'Installer cannot read clients');
select is((select count(*)::int from public.contracts), 0, 'Installer cannot read contracts');
select is((select count(*)::int from public.jobs), 0, 'Installer cannot read jobs');
select is((select count(*)::int from public.contractors), 1, 'Installer reads only their own company');

select throws_ok($$ insert into public.bids (org_id, work_package_id, contractor_id, status)
                    values ('11111111-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000001',
                            'dddddddd-0000-0000-0000-000000000001', 'awarded') $$,
                 '42501', null, 'Installer cannot write bids directly');
select throws_ok($$ select public.save_bid('99999999-0000-0000-0000-000000000002', public._t_bid('5000.00'), false) $$,
                 '55000', null, 'Cannot bid on a draft listing');
select throws_ok($$ select public.save_bid('99999999-0000-0000-0000-000000000003', public._t_bid('5000.00'), true) $$,
                 '55000', null, 'Cannot bid after the closing date');
select throws_ok($$ select public.save_bid('99999999-0000-0000-0000-000000000001', '{"labour_ex_gst": "5000.00"}'::jsonb, true) $$,
                 '22023', null, 'An incomplete bid cannot be submitted');

select lives_ok($$ select public.save_bid('99999999-0000-0000-0000-000000000001', public._t_bid('5000.00'), false) $$,
                'Installer saves a draft bid');
select is((select status::text from public.bids), 'draft', 'Saved bid is a draft');

-- ── Staff: drafts are sealed ───────────────────────────────────────────────
select public._t_as_user('aaaaaaaa-0000-0000-0000-000000000001');
select is((select count(*)::int from public.bids), 0, 'Staff cannot see a draft bid');

-- ── Alpha submits; Bravo submits a second bid ──────────────────────────────
select public._t_as_user('aaaaaaaa-0000-0000-0000-000000000002');
select lives_ok($$ select public.save_bid('99999999-0000-0000-0000-000000000001', public._t_bid('5000.00'), true) $$,
                'Installer submits their bid');
select results_eq($$ select status::text, total_ex_gst, duration_days from public.bids $$,
                  $$ values ('submitted', 6000.00::numeric, 4) $$,
                  'Submitted bid has the total and duration worked out');

select public._t_as_user('aaaaaaaa-0000-0000-0000-000000000003');
select is((select count(*)::int from public.bids), 0, 'An installer cannot see another installer’s bid');
select lives_ok($$ select public.save_bid('99999999-0000-0000-0000-000000000001', public._t_bid('4500.00'), true) $$,
                'Second installer submits');
select throws_ok($$ select public.award_bid((select id from public.bids), null) $$,
                 '42501', null, 'An installer cannot award a bid');

-- ── Other org sees nothing ─────────────────────────────────────────────────
select public._t_as_user('bbbbbbbb-0000-0000-0000-000000000001');
select is((select count(*)::int from public.work_packages) + (select count(*)::int from public.bids), 0,
          'Another organisation’s installer sees no listings or bids');
select throws_ok($$ select public.save_bid('99999999-0000-0000-0000-000000000001', public._t_bid('1.00'), true) $$,
                 'P0002', null, 'Another organisation’s installer cannot bid');

-- ── Staff award: winner awarded, the rest declined, listing and job move on ─
select public._t_as_user('aaaaaaaa-0000-0000-0000-000000000001');
select is((select count(*)::int from public.bids), 2, 'Staff see both submitted bids');
select lives_ok($$ select public.award_bid((select id from public.bids where contractor_id = 'dddddddd-0000-0000-0000-000000000002'), 'Sharp plan') $$,
                'Staff award a bid');
select results_eq($$ select contractor_id, status::text from public.bids order by contractor_id $$,
                  $$ values ('dddddddd-0000-0000-0000-000000000001'::uuid, 'declined'),
                            ('dddddddd-0000-0000-0000-000000000002'::uuid, 'awarded') $$,
                  'Winner is awarded and the other bid is declined');
select results_eq($$ select w.status::text, j.status::text from public.work_packages w join public.jobs j on j.id = w.job_id
                     where w.id = '99999999-0000-0000-0000-000000000001' $$,
                  $$ values ('awarded', 'awarded') $$,
                  'Listing and job are both marked awarded');

select public._t_as_user('aaaaaaaa-0000-0000-0000-000000000002');
select throws_ok($$ select public.save_bid('99999999-0000-0000-0000-000000000001', public._t_bid('1.00'), true) $$,
                 '55000', null, 'A bid cannot be changed after the job is awarded');

-- ── Invites ────────────────────────────────────────────────────────────────
select public._t_as_user('aaaaaaaa-0000-0000-0000-000000000004');
select is(public.claim_contractor_invite(), 'dddddddd-0000-0000-0000-000000000003'::uuid,
          'An invited installer is linked to their company on first sign-in');
select public._t_as_user('aaaaaaaa-0000-0000-0000-000000000006');
select is(public.claim_contractor_invite(), null, 'An unconfirmed email cannot claim an invite');

select * from finish();
rollback;
