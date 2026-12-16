-- Store one logical delivery file in one or more private storage objects.
alter table public.delivery_files
 drop constraint delivery_files_bytes_check,
 drop constraint delivery_files_mime_check,
 drop constraint delivery_files_filename_check,
 add column part_count integer not null default 1,
 add constraint delivery_files_bytes_check check (bytes > 0),
 add constraint delivery_files_mime_check check (length(mime)>0),
 add constraint delivery_files_filename_check check (length(filename)>0),
 add constraint delivery_files_part_count_check check (part_count>=1 and (part_count=1 or part_count=ceil(bytes::numeric/16777216)));
-- Remove the bucket-specific restrictions; the project's global object limit still applies.
update storage.buckets set file_size_limit=null, allowed_mime_types=null
where id='private-deliveries' and public=false;
