-- Visitors get the words of the interface. Names that people typed are for signed-in people only.
insert into public.name_translations (en, ar, kind, source) values
  ('Test word of the interface', 'كلمة', 'ui', 'test'), ('Test name somebody typed', 'اسم', 'name', 'test');
create function t.words(who text) returns text[] language plpgsql as $$
declare a text[];
begin
  if who is null then perform set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.jwt.claim.role', 'anon', true);
  else perform t.as_person(who); end if;
  select array_agg(w order by w collate "C") into a from (
    select en w from public.fn_name_translations_x() where en in ('Test word of the interface', 'Test name somebody typed')
    union all select 'old ' || en from public.fn_name_translations() where en in ('Test word of the interface', 'Test name somebody typed')) x;
  return a;
end $$;
select t.ok('access', 'a visitor gets interface words, no typed names',
  t.words(null) = array['Test word of the interface', 'old Test word of the interface'], array_to_string(t.words(null), ', '));
select t.ok('access', 'a signed-in person gets both', cardinality(t.words('seller')) = 4);
