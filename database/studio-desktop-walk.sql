alter table public.studio_desktop_images drop constraint studio_desktop_images_slot_check, add constraint studio_desktop_images_slot_check check (slot in ('ash','vision','ash_walk'));
