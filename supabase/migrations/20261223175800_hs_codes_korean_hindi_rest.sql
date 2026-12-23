-- Korean and Hindi for the remaining HS codes, and 17 Russian texts without the title of the next section.
-- The texts are loaded as data: on the live database they wait in net._http_response, row 9838 (code, Korean, Hindi,
-- separated by tabs). Where that row is missing, for example in a rebuild, the first statement changes nothing.
set local lock_timeout = '3s';

update md.hsc h
set hsc_desc_ko = coalesce(nullif(h.hsc_desc_ko, ''), k.ko),
    hsc_desc_hi = coalesce(nullif(h.hsc_desc_hi, ''), k.hi)
from (
  select split_part(l, E'\t', 1) as code, split_part(l, E'\t', 2) as ko, split_part(l, E'\t', 3) as hi
  from net._http_response r, regexp_split_to_table(r.content, E'\n') l
  where r.id = 9838 and r.status_code = 200 and l ~ '^[0-9]{6}\t[^\t]+\t[^\t]+$'
) k
where left(h.hs_code, 6) = k.code
  and (coalesce(h.hsc_desc_ko, '') = '' or coalesce(h.hsc_desc_hi, '') = '');

update md.hsc
set hsc_desc_ko = '전기에너지', hsc_desc_hi = 'विद्युत ऊर्जा'
where hs_code = '2716000000' and coalesce(hsc_desc_ko, '') = '';

update md.hsc
set hsc_desc_ru = regexp_replace(hsc_desc_ru, '\s+[IVXХ]+\.\s+[А-ЯЁ][А-ЯЁ ,;:-]{6,}$', '')
where hsc_desc_ru ~ '\s+[IVXХ]+\.\s+[А-ЯЁ][А-ЯЁ ,;:-]{6,}$';

comment on column md.hsc.hsc_desc_ko is 'Korean text: translation by Claude from the official texts, not an official text.';
comment on column md.hsc.hsc_desc_hi is 'Hindi text: translation by Claude from the official texts, not an official text.';
