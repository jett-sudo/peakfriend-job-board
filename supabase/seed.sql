-- Local development seed. Never run against production.
-- Sign in locally with admin@peakfriend.test / password123 (or pm@, contractor@, client@).

insert into public.organisations (id, name, ref_prefix)
values ('00000000-0000-0000-0000-0000000000a1', 'PeakFriend Security', 'PF');

do $$
declare
  u record;
begin
  for u in
    select * from (values
      ('00000000-0000-0000-0000-00000000aa01'::uuid, 'admin@peakfriend.test',      'admin'::public.app_role,      'Admin User'),
      ('00000000-0000-0000-0000-00000000aa02'::uuid, 'pm@peakfriend.test',         'pm'::public.app_role,         'Project Manager'),
      ('00000000-0000-0000-0000-00000000aa03'::uuid, 'contractor@peakfriend.test', 'contractor'::public.app_role, 'Test Contractor'),
      ('00000000-0000-0000-0000-00000000aa04'::uuid, 'client@peakfriend.test',     'client'::public.app_role,     'Test Client')
    ) as t(id, email, role, name)
  loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
            extensions.crypt('password123', extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.name),
            now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email),
            'email', now(), now(), now());
    insert into public.profiles (user_id, org_id, role, full_name)
    values (u.id, '00000000-0000-0000-0000-0000000000a1', u.role, u.name);
  end loop;
end $$;

insert into public.clients (id, org_id, name, type, email) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'Sample Builders Pty Ltd', 'commercial', 'ops@sample-builders.test'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a1', 'Sample Residence', 'residential', null);

insert into public.sites (org_id, client_id, label, street, suburb, state, postcode) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', 'Head office', '1 Example Street', 'Malvern', 'VIC', '3144');

-- ── Job board sample data ──────────────────────────────────────────────────
insert into public.contractors (id, org_id, company_name, contact_name, email, licence_no, trades, status) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'Test Contractor Pty Ltd', 'Test Contractor',
   'contractor@peakfriend.test', '000-000-00S', '{CCTV,Cabling}', 'active'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000a1', 'Invited Installs', 'Not Signed In Yet',
   'invited@peakfriend.test', null, '{Access control}', 'invited');

update public.profiles set contractor_id = '00000000-0000-0000-0000-0000000000d1'
where user_id = '00000000-0000-0000-0000-00000000aa03';

insert into public.contracts (id, org_id, client_id, title, status, client_value_ex_gst) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1',
   'Head office CCTV upgrade', 'active', 28000);
insert into public.jobs (id, org_id, contract_id, title, scope_summary, trades) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e1',
   'Head office CCTV upgrade', 'Replace the analogue system with 16 IP cameras and a new recorder.', '{CCTV,Cabling}');

insert into public.work_packages (org_id, job_id, title, brief, suburb, state, trades, site_visit, bids_due_on, start_from, status, published_at) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1',
   '16-camera CCTV upgrade — two-storey office',
   E'Remove the existing analogue system and install 16 IP cameras (12 internal domes, 4 external bullets) with a 32-channel recorder.\n\nCameras and recorder are supplied. You supply cable, fixings and labour.\n\nIncludes commissioning, remote-view setup and a handover walk-through with the site manager.',
   'Malvern', 'VIC', '{CCTV,Cabling}', 'Inspections by appointment, weekdays 9am to 4pm.',
   current_date + 14, current_date + 28, 'open', now());
update public.jobs set status = 'out_to_bid' where id = '00000000-0000-0000-0000-0000000000f1';

-- Open demo (DEMO_MODE=on): guests act as this org's staff or as Test Contractor.
insert into private.demo_settings (enabled, org_id, contractor_id)
values (true, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1')
on conflict (id) do update set enabled = excluded.enabled, org_id = excluded.org_id, contractor_id = excluded.contractor_id;
