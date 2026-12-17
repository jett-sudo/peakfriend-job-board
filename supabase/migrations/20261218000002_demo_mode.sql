-- Open demo: lets a guest (Supabase anonymous sign-in) act as staff or as one
-- installer in a single organisation, with no password.
--
-- Off unless a row exists in private.demo_settings with enabled = true. Turning
-- the demo off takes two steps: set enabled = false here, and switch off
-- anonymous sign-ins in Supabase Auth. Never enable it on a database that
-- holds real client data: every guest gets full staff access to the org.

create table private.demo_settings (
  id            boolean primary key default true check (id),  -- one row only
  enabled       boolean not null default false,
  org_id        uuid not null references public.organisations (id) on delete cascade,
  contractor_id uuid not null,
  foreign key (org_id, contractor_id) references public.contractors (org_id, id) on delete cascade
);

/** Turns the current guest into demo staff ('staff') or the demo installer ('installer'). */
create or replace function public.enter_demo(p_as text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_demo private.demo_settings;
begin
  select * into v_demo from private.demo_settings where enabled;
  if not found then
    raise exception 'The demo is switched off' using errcode = '42501';
  end if;
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) is not true then
    raise exception 'Only guest sessions can enter the demo' using errcode = '42501';
  end if;
  if p_as not in ('staff', 'installer') then
    raise exception 'Choose staff or installer' using errcode = '22023';
  end if;

  insert into public.profiles (user_id, org_id, role, full_name, contractor_id)
  values (
    v_uid, v_demo.org_id,
    case when p_as = 'staff' then 'admin'::public.app_role else 'contractor'::public.app_role end,
    case when p_as = 'staff' then 'Demo visitor' else 'Demo installer' end,
    case when p_as = 'installer' then v_demo.contractor_id end
  )
  on conflict (user_id) do update
    set role          = excluded.role,
        full_name     = excluded.full_name,
        contractor_id = excluded.contractor_id
  -- Only ever rewrite a guest's own demo profile, never a real account's.
  where public.profiles.org_id = v_demo.org_id;

  return p_as;
end $$;

revoke all on function public.enter_demo(text) from public, anon;
grant execute on function public.enter_demo(text) to authenticated;
