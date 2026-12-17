-- Private buckets. Objects live under "<org_id>/..." and only staff of that org can touch them.
-- Downloads go through short-lived signed URLs created server-side.

insert into storage.buckets (id, name, public, file_size_limit)
values ('imports', 'imports', false, 20971520),      -- 20 MB
       ('documents', 'documents', false, 52428800)   -- 50 MB
on conflict (id) do nothing;

create policy "Staff manage their org's files" on storage.objects
  for all to authenticated
  using (
    bucket_id in ('imports', 'documents')
    and (storage.foldername(name))[1] = private.auth_org_id()::text
    and private.is_staff()
  )
  with check (
    bucket_id in ('imports', 'documents')
    and (storage.foldername(name))[1] = private.auth_org_id()::text
    and private.is_staff()
  );
