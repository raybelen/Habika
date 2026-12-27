insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('manuscripts', 'manuscripts', false, 10485760,
  array['application/vnd.openxmlformats-officedocument.wordprocessingml.document']);

-- Immutable versions. The first folder is the project UUID, never a supplied owner ID.
create policy manuscript_read on storage.objects for select to authenticated
using (
  bucket_id = 'manuscripts'
  and (storage.foldername(name))[1] in
    (select id::text from public.projects where owner_id = (select auth.uid()))
);

create policy manuscript_upload on storage.objects for insert to authenticated
with check (
  bucket_id = 'manuscripts'
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}-[a-zA-Z0-9_. -]{1,100}\.docx$'
  and (storage.foldername(name))[1] in
    (select id::text from public.projects where owner_id = (select auth.uid()) and status <> 'archived')
);

create policy manuscript_remove on storage.objects for delete to authenticated
using (
  bucket_id = 'manuscripts'
  and (storage.foldername(name))[1] in
    (select id::text from public.projects where owner_id = (select auth.uid()))
);
