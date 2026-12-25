-- People keep views of the lists (what is searched, in which order) beside the layouts of the tables, under the key view:<list>.
-- Resetting everyone's table layouts leaves these views, as it leaves the theme and text size.
create or replace function public.fn_layouts_reset_all()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare n integer;
begin
  if not public.is_super_admin() then raise exception 'Only the Portal Super Admin can reset everyone''s table layouts'; end if;
  delete from ui_table_layouts where table_key <> '_appearance' and table_key not like 'view:%';
  get diagnostics n = row_count;
  return n;
end $function$;
