-- The name of a person is written the same way everywhere: Nadia FAWZY. Of the first name only the first letter is a capital,
-- the rest of the name is all capitals. It is stored like that, so every screen, e-mail, document and list shows it. A name
-- of one word has no last name to tell apart and stays as it was typed.

create function core.trg_person_name() returns trigger
language plpgsql set search_path to ''
as $$
declare
  w text := btrim(regexp_replace(new.full_name, '\s+', ' ', 'g'));
  first_name text := split_part(w, ' ', 1);
begin
  if w like '% %' then
    new.full_name := initcap(first_name) || upper(substr(w, length(first_name) + 1));
  end if;
  return new;
end $$;
revoke all on function core.trg_person_name() from public, anon, authenticated;
comment on function core.trg_person_name() is 'Writes the name of a person as Nadia FAWZY: first name with one capital, the rest all capitals';

create trigger b_person_name before insert or update of full_name on public.users for each row execute function core.trg_person_name();
create trigger b_person_name before insert or update of full_name on public.portal_invites for each row execute function core.trg_person_name();
create trigger b_person_name before insert or update of full_name on public.organization_signups for each row execute function core.trg_person_name();

-- The names that are there already: the triggers write them
update public.users set full_name = full_name where full_name like '% %';
update public.portal_invites set full_name = full_name where full_name like '% %';
update public.organization_signups set full_name = full_name where full_name like '% %';
