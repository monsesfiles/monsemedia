-- Multiple owner-configured payment options. Existing preferred methods, visibility
-- and payment ledger remain unchanged. No payment processor or automatic charge.
begin;
alter table public.project_production
  add column payment_options jsonb not null default '[]'::jsonb;

-- Extend the existing preferred-method URL check only for a provider-issued Zelle QR URL.
-- Preserve all old Cash App and PayPal links.
alter table public.project_production add constraint project_production_payment_url_allowed
 check (payment_url is null or (length(payment_url)<=500 and payment_method is not null and (
   (payment_method='cash_app' and payment_url ~ '^https://cash[.]app/[$][A-Za-z0-9_]+/?$')
   or (payment_method='paypal' and payment_url ~ '^https://(paypal[.]me|www[.]paypal[.]com|paypal[.]com)/[A-Za-z0-9/_-]+/?$')
   or (payment_method='zelle' and payment_url ~ '^https://enroll[.]zellepay[.]com/qr-codes/?[?]data=[A-Za-z0-9%+_~.=-]+$')
 )));
alter table public.project_production drop constraint project_production_check1;

create function studio_private.check_project_payment_options() returns trigger
language plpgsql security invoker set search_path='' as $$
declare item jsonb; method text; url text; note text; seen text[] := array[]::text[];
begin
 if jsonb_typeof(new.payment_options) is distinct from 'array' then
   raise exception 'Payment options must be a list';
 end if;
 if jsonb_array_length(new.payment_options)>7 then
   raise exception 'At most seven additional payment methods are allowed';
 end if;
 if new.payment_method is not null then seen:=array_append(seen,new.payment_method); end if;
 for item in select value from jsonb_array_elements(new.payment_options) loop
   if jsonb_typeof(item) is distinct from 'object' then raise exception 'Invalid payment option'; end if;
   if (item - array['method','url','note']) <> '{}'::jsonb
      or jsonb_typeof(item->'method') is distinct from 'string'
      or coalesce(jsonb_typeof(item->'url'),'null') not in ('null','string')
      or coalesce(jsonb_typeof(item->'note'),'null') not in ('null','string')
   then raise exception 'Invalid payment option fields'; end if;
   method:=item->>'method'; url:=item->>'url'; note:=item->>'note';
   if method not in ('cash','check','cash_app','paypal','zelle','chime','onepay','other') or method=any(seen)
   then raise exception 'Choose a different allowed payment method for each option'; end if;
   seen:=array_append(seen,method);
   if url is null and coalesce(length(btrim(note)),0)=0 then
     raise exception 'An additional payment method requires a link or instructions'; end if;
   if note is not null and length(note)>500 then raise exception 'Payment instructions are too long'; end if;
   if url is not null and (length(url)>500 or not (
     (method='cash_app' and url ~ '^https://cash[.]app/[$][A-Za-z0-9_]+/?$')
     or (method='paypal' and url ~ '^https://(paypal[.]me|www[.]paypal[.]com|paypal[.]com)/[A-Za-z0-9/_-]+/?$')
     or (method='zelle' and url ~ '^https://enroll[.]zellepay[.]com/qr-codes/?[?]data=[A-Za-z0-9%+_~.=-]+$')
   )) then raise exception 'Unsupported payment link'; end if;
 end loop;
 return new;
end $$;
revoke all on function studio_private.check_project_payment_options() from public,anon,authenticated;
create trigger project_payment_options_guard before insert or update of payment_options,payment_method
on public.project_production for each row execute function studio_private.check_project_payment_options();

grant insert(payment_options),update(payment_options) on public.project_production to authenticated;
-- Existing SELECT and RLS checks require studio owner or linked client with sharing enabled.
-- No new policies or public/anon grants. Payment records and gallery gates are untouched.
commit;
