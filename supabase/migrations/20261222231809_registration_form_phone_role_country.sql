-- Registration form: required phone with the country's dial prefix and number format, a choice of function (Logistics Director with
-- several organizations, Logistics Manager with one), and the tax ID format of the chosen country.
-- Phone formats: libphonenumber-js 1.13.19 metadata (MIT), example numbers only. Tax ID patterns: made from md.cnt.tax_id_format;
-- empty where the length is not confirmed. They only warn, because most descriptions do not come from the tax offices themselves.
set local lock_timeout = '3s';

-- 1. Countries list: three more columns
alter table md.cnt
  add column if not exists phone_format text,
  add column if not exists phone_pattern text,
  add column if not exists tax_id_pattern text;
comment on column md.cnt.phone_format is 'Example mobile number as people write it after the country calling code, for example 100 123 4567.';
comment on column md.cnt.phone_pattern is 'Regular expression for a landline or mobile number after the country calling code, digits only. Checked by public.fn_phone_full.';
comment on column md.cnt.tax_id_pattern is 'Regular expression for the tax ID, letters and digits only. The registration form warns when a number does not fit; empty = no check.';

update public.mdx_tables t
   set cols = (select jsonb_agg(x.c order by x.k, x.o) from (
                 select c, case when c ->> 'n' = 'ACTIVE' then 3 else 1 end k, o from jsonb_array_elements(t.cols) with ordinality e(c, o)
                 union all
                 select c, 2, o from jsonb_array_elements('[{"n": "PHONE_FORMAT", "t": "text"}, {"n": "PHONE_PATTERN", "t": "text"}, {"n": "TAX_ID_PATTERN", "t": "text"}]')
                   with ordinality n(c, o)) x),
       updated_at = now()
 where t.code = 'CNT' and not t.cols @> '[{"n": "PHONE_FORMAT"}]';

-- A database built from the files has no rows in public.mdx_tables, so there the view gets the same columns here.
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass); v_old text := 'COALESCE(cnt.extra, ''{}''::jsonb) || ';
begin
  if exists (select 1 from public.mdx_tables where code = 'CNT') then return; end if;
  if position(v_old in v) = 0 then raise exception 'public.mdx_rows: the country columns were not found'; end if;
  execute 'create or replace view public.mdx_rows as ' || replace(v, v_old, v_old ||
    'jsonb_strip_nulls(jsonb_build_object(''PHONE_FORMAT'', cnt.phone_format, ''PHONE_PATTERN'', cnt.phone_pattern, ''TAX_ID_PATTERN'', cnt.tax_id_pattern)) || ');
end $do$;

with v(code, phone_format, phone_pattern, tax_id_pattern) as (values
  ('AD', '312 345', '^([78]\d{5}|690\d{6}|[356]\d{5})$', '^[A-Z]\d{6}[A-Z]$'),
  ('AE', '50 123 4567', '^([2-4679][2-8]\d{6}|5[02-68]\d{7})$', '^\d{15}$'),
  ('AF', '70 123 4567', '^(([25][0-8]|[34][0-4]|6[0-5])[2-9]\d{6}|7\d{8})$', '^\d{9}$'),
  ('AG', '268 464 1234', '^(268(4(6[0-38]|84)|56[0-2])\d{4}|268(464|7(1[3-9]|[28]\d|3[0246]|64|7[0-689]))\d{4})$', '^\d{6,7}$'),
  ('AI', '264 235 1234', '^(264(292|4(6[12]|9[78]))\d{4}|264(235|4(69|7[67])|5(3[6-9]|8[1-4])|7(29|72))\d{4})$', '^\d{10}$'),
  ('AL', '67 212 3456', '^(4505[0-2]\d{3}|([2358][16-9]\d[2-9]|4410)\d{4}|([2358][2-5][2-9]|4([2-57-9][2-9]|6\d))\d{5}|6([78][2-9]|9\d)\d{6})$', '^[A-Z]\d{8}[A-Z]$'),
  ('AM', '77 123456', '^(((1[0-25]|47)\d|2(2[2-46]|3[1-8]|4[2-69]|5[2-7]|6[1-9]|8[1-7])|3[12]2)\d{5}|(33|4[1349]|55|77|88|9[13-9])\d{6})$', '^\d{8}$'),
  ('AO', '923 123 456', '^(2\d([0134][25-9]|[25-9]\d)\d{5}|9[1-79]\d{7})$', '^\d{10}$'),
  ('AR', '9 11 2345 6789', '^((11|[89]\d\d)\d{8}|[2368]\d{9})$', '^\d{11}$'),
  ('AS', '684 733 1234', '^(684(274|6(22|33|44|55|77|88|9[19]))\d{4}|684(2(48|5[2468]|7[246])|7(3[13]|70|82))\d{4})$', '^\d{9}$'),
  ('AT', '664 123456', '^(1\d{3,12}|2\d{6,12}|43(2\d{4,5}|[3467]\d{4}|5[02-9]\d{3,9}|8\d{4,6}|9\d{4,7})|5\d{4,12}|8\d{7,12}|9\d{8,12}|([367]\d|4[0-24-9])\d{4,11})$', '^(ATU)?\d{8}$'),
  ('AU', '412 345 678', '^(1([0-79]\d{7}(\d(\d{2})?)?|8[0-24-9]\d{7})|[2-478]\d{8}|1\d{4,7})$', '^\d{11}$'),
  ('AW', '560 1234', '^(5(2\d|8[1-9])\d{4}|(290|5[69]\d|6([03]0|22|4[0-2]|[69]\d)|7([34]\d|7[07])|9(6[45]|9[4-8]))\d{4})$', '^\d{8}$'),
  ('AX', '41 2345678', '^(18[1-8]\d{3,6}|(4[0-8]|50)\d{4,8})$', '^(FI)?\d{8}$'),
  ('AZ', '40 123 45 67', '^(365\d{6}|([124579]\d|60|88)\d{7})$', '^\d{10}$'),
  ('BA', '61 123 456', '^(6\d{8}|([35689]\d|49|70)\d{6})$', '^\d{12}$'),
  ('BB', '246 250 1234', '^((246|[58]\d\d|900)\d{7})$', '^\d{13}$'),
  ('BD', '1812 345678', '^([1-469]\d{9}|8[0-79]\d{7,8}|[2-79]\d{8}|[2-9]\d{7}|[3-9]\d{6}|[57-9]\d{5})$', '^\d{13}$'),
  ('BE', '450 00 12 34', '^(80[2-8]\d{5}|(1[0-69]|[23][2-8]|4[23]|5\d|6[013-57-9]|71|8[1-79]|9[2-4])\d{6}|4[5-9]\d{7})$', '^(BE)?\d{10}$'),
  ('BF', '70 12 34 56', '^(2[045]\d{6}|(0[1-7]|4[4-6]|5[0-8]|[67]\d)\d{6})$', '^\d{8}[A-Z]$'),
  ('BG', '43 012 345', '^(00800\d{7}|[2-7]\d{6,7}|[89]\d{6,8}|2\d{5})$', '^(BG)?\d{9,10}$'),
  ('BH', '3600 1234', '^([136-9]\d{7})$', '^\d{15}$'),
  ('BI', '79 56 12 34', '^((22|31)\d{6}|(29|6[1-9]|7[125-9])\d{6})$', null),
  ('BJ', '01 95 12 34 56', '^(012\d{7}|01(2[5-9]|[4-69]\d)\d{6})$', '^\d{13}$'),
  ('BL', '690 00 12 34', '^((59(0([0-589]\d|6[0-689]|7[07-9])|87\d)|80[6-9]\d\d)\d{4}|(69(0\d\d|1(2[2-9]|3[0-5]))|7090[0-4])\d{4})$', '^\d{9}$'),
  ('BM', '441 370 1234', '^(441([46]\d\d|5(4\d|60|89))\d{4}|441([2378]\d|5[0-39]|9[02])\d{5})$', null),
  ('BN', '712 3456', '^(22[0-7]\d{4}|(2[013-9]|[34]\d|5[0-25-9])\d{5}|(22[89]|[78]\d\d)\d{4})$', '^(P|RC|RFC)[0-9A-Z]{8}$'),
  ('BO', '71234567', '^(([2-7]\d\d|8001)\d{5})$', '^\d{9,15}$'),
  ('BQ', '318 1234', '^((318[023]|41(6[023]|70)|7(1[578]|2[05]|50)\d)\d{3}|(31(8[14-8]|9[14578])|416[14-9]|7(0[01]|7[07]|8\d|9[056])\d)\d{3})$', '^\d{9}$'),
  ('BR', '11 96123 4567', '^(([14689][1-9]|2[12478]|3[1-578]|5[13-5]|7[13-579])[2-5]\d{7}|([14689][1-9]|2[12478]|3[1-578]|5[13-5]|7[13-579])(7|9\d)\d{7})$', '^[0-9A-Z]{12}[0-9]{2}$'),
  ('BS', '242 359 1234', '^((242|[58]\d\d|900)\d{7})$', '^\d{9}$'),
  ('BT', '17 12 34 56', '^((2[3-6]|[34][5-7]|5[236]|6[2-46]|7[246]|8[2-4])\d{5}|(1[67]|[78]7)\d{6})$', null),
  ('BW', '71 123 456', '^(90\d{5}|(0800|[2-6]|(7|800)\d)\d{6})$', '^(BW)?\d{11}$'),
  ('BY', '29 491 19 11', '^(([12]\d|33|44|902)\d{7}|8(0[0-79]\d{5,7}|[1-7]\d{9})|8(1[0-489]|[5-79]\d)\d{7}|8[1-79]\d{6,7}|8[0-79]\d{5}|8\d{5})$', '^\d{9}$'),
  ('BZ', '622 1234', '^((2([02]\d|36|[68]0)|[3-58]([02]\d|[68]0)|7([02]\d|32|[68]0))\d{4}|6[0-35-7]\d{5})$', '^\d{6}$'),
  ('CA', '506 234 5678', '^([2-9]\d{9}|3\d{6})$', '^\d{9}(R[TC]\d{4})?$'),
  ('CC', '412 345 678', '^(1([0-79]\d{8}(\d{2})?|8[0-24-9]\d{7})|[148]\d{8}|1\d{5,7})$', '^\d{11}$'),
  ('CD', '991 234 567', '^(((12|573)\d\d|276)\d{5}|[1-6]\d{6}|88\d{5}|(8[0-79]|9[016-9])\d{7})$', '^[A-Z]\d{7}[A-Z]$'),
  ('CF', '70 01 23 45', '^((2[12]|61)\d{6}|7[02-7]\d{6})$', null),
  ('CG', '06 123 4567', '^(222[1-589]\d{5}|026(1[0-5]|6[6-9])\d{4}|0([14-6]\d\d|2(40|5[5-8]|6[07-9]))\d{5})$', '^[MP]\d{15,16}$'),
  ('CH', '78 123 45 67', '^((2[12467]|3[1-4]|4[134]|5[256]|6[12]|[7-9]1)\d{7}|(6[89]|7[235-9])\d{7})$', '^(CHE)?\d{9}(MWST|TVA|IVA)?$'),
  ('CI', '01 23 45 6789', '^(2([15]\d{3}|7(2(0[23]|1[2357]|2[245]|3[45]|4[3-5])|3(06|1[69]|[2-6]7)))\d{5}|0[157]\d{8})$', '^\d{7}[A-Z]$'),
  ('CK', '71 234', '^((2\d|3[13-7]|4[1-5])\d{3}|[578]\d{4})$', '^\d{5}$'),
  ('CL', '2 2123 4567', '^(12300\d{6}|6\d{9,10}|[2-9]\d{8})$', '^\d{7,8}[0-9K]$'),
  ('CM', '6 71 23 45 67', '^(2(22|33)\d{6}|(24[23]|6([25-9]\d|4[0-2]))\d{6})$', '^[A-Z]\d{12}[A-Z]$'),
  ('CN', '131 2345 6789', '^(((1[03-689]|2\d)\d\d|6)\d{8}|1\d{10}|[126]\d{6}(\d(\d{2})?)?|86\d{5,6}|([3-579]\d|8[0-57-9])\d{5,9})$', '^[0-9A-Z]{18}$'),
  ('CO', '321 1234567', '^((46|60\d\d)\d{6}|(1\d|[39])\d{9})$', '^\d{9,10}$'),
  ('CR', '8312 3456', '^(2(010|1(0[7-9]|[1-9]\d)|[24-7]\d\d)\d{4}|(3005\d|6500[01])\d{3}|(5[07]|6[0-4]|7[0-3]|8[3-9])\d{6})$', '^\d{10}$'),
  ('CU', '5 1234567', '^((3[23]|4[89])\d{4,6}|(31|4[36]|8(0[25]|78)\d)\d{6}|(2[1-4]|4[1257]|7\d)\d{5,6}|(5\d|6[2-4])\d{6})$', null),
  ('CV', '991 12 34', '^(2(2[1-7]|3[0-8]|4[12]|5[1256]|6\d|7[1-3]|8[1-5])\d{4}|(36|5[1-37-9]|9\d)\d{5})$', '^\d{9}$'),
  ('CW', '9 518 1234', '^(([34]1|60|(7|9\d)\d)\d{5})$', '^\d{9}$'),
  ('CX', '412 345 678', '^(1([0-79]\d{8}(\d{2})?|8[0-24-9]\d{7})|[148]\d{8}|1\d{5,7})$', '^\d{11}$'),
  ('CY', '96 123456', '^(2[2-6]\d{6}|9(10|[4-79]\d)\d{5})$', '^(CY)?\d{8}[A-Z]$'),
  ('CZ', '601 123 456', '^((2\d|3[1257-9]|4[16-9]|5[13-9])\d{7}|7060\d{5}|(60[1-8]|7(0[2-5]|19|[2379]\d))\d{6})$', '^(CZ)?\d{8,10}$'),
  ('DE', '1512 3456789', '^([2579]\d{5,14}|490[579]\d{1,4}|49(01|[34]0|69|8\d)\d\d?|49(0[468]|37|49|60|7[089]|9\d)\d{1,3}|49(0[023]|2[024-9]|3[2-689]|7[1-7])\d{1,8}|(1|[368]\d|4[0-8])\d{3,13}|49([15]\d|2[13]|31|[46][1-8])\d{1,9})$', '^(DE)?\d{9}$'),
  ('DJ', '77 83 10 01', '^(2(1[2-5]|7[45])\d{5}|77\d{6})$', null),
  ('DK', '34 41 23 45', '^([2-9]\d{7})$', '^(DK)?\d{8}$'),
  ('DM', '767 225 1234', '^(767(2(55|66)|4(2[01]|4[0-25-9])|50[0-4])\d{4}|767(2([2-4689]5|7[5-7])|31[5-7]|61[1-8]|70[1-6])\d{4})$', '^\d{6}$'),
  ('DO', '809 234 5678', '^(([58]\d\d|900)\d{7})$', '^\d{9}$'),
  ('DZ', '551 23 45 67', '^(([1-4]\d\d|9619)\d{5}|5(4[0-29]|6[0-5])\d{6}|(55|6\d|7[7-9])\d{7})$', '^(\d{15}|\d{20})$'),
  ('EC', '99 123 4567', '^([2-7][2-7]\d{6}|964[0-2]\d{5}|9(3[0-29]|[57][89]|6[0-36-9]|[89]\d)\d{6})$', '^\d{13}$'),
  ('EE', '5123 4567', '^(8\d{9}|[4578]\d{7}|([3-8]\d|90)\d{5})$', '^(EE)?\d{9}$'),
  ('EG', '100 123 4567', '^(13[23]\d{6}|(15|57)\d{6,7}|(2\d|3|4[05-8]|5[05]|6[24-689]|8[2468]|9[235-7])\d{7}|1[0-25]\d{8})$', '^\d{9}$'),
  ('EH', '6 50 12 34 56', '^(528[89]\d{5}|(6([0-79]\d|8[0-247-9])|7([016-8]\d|2[0-8]|3[01]|5[0-5]))\d{6})$', null),
  ('ER', '7 123 456', '^((1(1[12568]|[24]0|55|6[146])|8\d\d)\d{4}|(17[1-3]|7\d\d)\d{4})$', null),
  ('ES', '612 34 56 78', '^(400\d{6}|(51|[6-9]\d)\d{7})$', '^(ES)?[0-9A-Z][0-9]{7}[0-9A-Z]$'),
  ('ET', '91 123 4567', '^((11|[2-57-9]\d)\d{7})$', '^\d{10}$'),
  ('FI', '41 2345678', '^(1[3-7][1-8]\d{3,6}|(19[1-8]|[23568][1-8]\d|9(00|[1-8]\d))\d{2,6}|(4[0-8]|50)\d{4,8})$', '^(FI)?\d{8}$'),
  ('FJ', '701 2345', '^(603\d{4}|(3[0-6]|6[25-7]|8[58])\d{5}|([279]\d|45|5[01568]|8[034679])\d{5})$', '^\d{9,10}$'),
  ('FK', '51234', '^([2-47]\d{4}|[56]\d{4})$', null),
  ('FM', '350 1234', '^(([39]\d\d|820)\d{4})$', null),
  ('FO', '21 12 34', '^((20|[34]\d|8[19])\d{4}|([27][1-9]|5\d|9[16])\d{4})$', '^\d{6}$'),
  ('FR', '6 12 34 56 78', '^((26[013-9]|59[1-35-9])\d{6}|([13]\d|2[0-57-9]|4[1-9]|5[0-8])\d{7}|(6([0-24-8]\d|3[0-8]|9[589])|7[3-9]\d)\d{6})$', '^(FR)?([0-9A-Z]{2})?\d{9}$'),
  ('GA', '06 03 12 34', '^([01]1\d{6}|((0[2-7]|7[467])\d|6(0[0-4]|10|[256]\d))\d{5}|[2-7]\d{6})$', '^\d{7}[A-Z]$'),
  ('GB', '7400 123456', '^([1-357-9]\d{9}|[18]\d{8}|8\d{6})$', '^(GB)?(\d{9}|\d{12})$'),
  ('GD', '473 403 1234', '^((473|[58]\d\d|900)\d{7})$', null),
  ('GE', '555 12 34 56', '^(([3-57]\d\d|800)\d{6})$', '^\d{9}$'),
  ('GF', '694 20 12 34', '^((59(4([02-49]\d|1[0-5]|5[6-9]|6[0-3]|80)|88\d)|80[6-9]\d\d)\d{4}|(694([0-249]\d|3[0-8])|7093[0-3])\d{4})$', '^\d{9}$'),
  ('GG', '7781 123456', '^(1481[25-9]\d{5}|7((781|839)\d|911[17])\d{5})$', '^\d{1,6}$'),
  ('GH', '23 123 4567', '^([235]\d{8}|800\d{5,6})$', '^[A-Z][0-9A-Z]{10}$'),
  ('GI', '57123456', '^(2190[0-2]\d{3}|2(0([02]\d|3[01])|16[24-9]|2[2-5]\d)\d{4}|5251[0-4]\d{3}|(5([146-8]\d\d|250)|60(1[01]|6\d))\d{4})$', '^\d{5,6}$'),
  ('GL', '22 12 34', '^((19|3[1-7]|[68][1-9]|70|9\d)\d{4}|[245]\d{5})$', '^\d{8}$'),
  ('GM', '301 2345', '^([48]\d{8}|[2-9]\d{6})$', '^\d{10}$'),
  ('GN', '601 12 34 56', '^(3(0(24|3[12]|4[1-35-7]|5[13]|6[189]|[78]1|9[1478])|1\d\d)\d{4}|6[0-356]\d{7})$', '^\d{9}$'),
  ('GP', '690 00 12 34', '^((59(0([0-589]\d|6[0-689]|7[07-9])|87\d)|80[6-9]\d\d)\d{4}|(69(0\d\d|1(2[2-9]|3[0-5]))|7090[0-4])\d{4})$', '^\d{9}$'),
  ('GQ', '222 123 456', '^(33[0-24-9]\d[46]\d{4}|3(33|5\d)\d[7-9]\d{4}|(222|55\d)\d{6})$', '^\d{5}[A-Z]{2}\d{2}$'),
  ('GR', '691 234 5678', '^(5005000\d{3}|8\d{9,11}|([269]\d|70)\d{8})$', '^(EL|GR)?\d{9}$'),
  ('GS', '51234', '^([2-47]\d{4}|[56]\d{4})$', null),
  ('GT', '5123 4567', '^([267][2-9]\d{6}|([3-5]\d\d|80[0-4])\d{5})$', '^\d{1,11}[0-9K]$'),
  ('GU', '671 300 1234', '^(([58]\d\d|671|900)\d{7})$', '^\d{9}$'),
  ('GW', '955 012 345', '^(443\d{6}|9(5\d|6[569]|77)\d{6})$', null),
  ('GY', '609 1234', '^(([2-8]\d{3}|9008)\d{3})$', '^\d{9}$'),
  ('HK', '5123 4567', '^(8[0-46-9]\d{6,7}|9\d{4,7}|([2-7]|9\d{3})\d{7})$', '^\d{8}$'),
  ('HN', '9123 4567', '^(8\d{10}|[237-9]\d{7})$', '^\d{14}$'),
  ('HR', '92 123 4567', '^([2-69]\d{8}|80\d{5,7}|[1-79]\d{7}|6\d{6})$', '^(HR)?\d{11}$'),
  ('HT', '34 10 1234', '^(2(2\d|5[1-5]|81|9[149])\d{5}|([34]\d|5[568])\d{6})$', null),
  ('HU', '20 123 4567', '^((1\d|[27][2-9]|3[2-7]|4[24-9]|5[2-79]|6[23689]|8[2-57-9]|9[2-69])\d{6}|([257]0|3[01])\d{7})$', '^(HU)?(\d{8}|\d{11})$'),
  ('ID', '812 345 678', '^(00[1-9]\d{9,14}|([1-36]|8\d{5})\d{6}|00\d{9}|[1-9]\d{8,10}|[2-9]\d{7})$', '^\d{15,16}$'),
  ('IE', '85 012 3456', '^((1\d|[2569])\d{6,8}|4\d{6,9}|7\d{8}|8\d{8,9})$', '^(IE)?[0-9][0-9A-Z][0-9]{5}[A-Z]{1,2}$'),
  ('IL', '50 234 5678', '^(1\d{6}(\d{3,5})?|[57]\d{8}|[1-489]\d{7})$', '^\d{9}$'),
  ('IM', '7924 123456', '^(1624(230|[5-8]\d\d)\d{3}|76245[06]\d{4}|7(4576|[59]24\d|62(0\d|4[0-4689]))\d{5})$', '^(GB)?(\d{9}|\d{12})$'),
  ('IN', '81234 56789', '^((000800|[2-9]\d\d)\d{7}|1\d{7,12})$', '^[0-9]{2}[0-9A-Z]{13}$'),
  ('IO', '380 1234', '^(37\d{5}|38\d{5})$', null),
  ('IQ', '791 234 5678', '^(1\d{7}|(2[13-5]|3[02367]|4[023]|5[03]|6[026])\d{6,7}|7[3-9]\d{8})$', null),
  ('IR', '912 345 6789', '^(([1-8]\d\d|9)\d{3,4}|([1-8]\d|9[0-79])\d{8})$', '^\d{11}$'),
  ('IS', '611 1234', '^((38\d|[4-9])\d{6})$', '^\d{5,6}$'),
  ('IT', '312 345 6789', '^(0\d{5,11}|1\d{8,10}|3([0-8]\d{7,10}|9\d{7,8})|(43|55|70)\d{8}|8\d{5}(\d{2,4})?)$', '^(IT)?\d{11}$'),
  ('JE', '7797 712345', '^(1534[0-24-8]\d{5}|7(((50|82)9|937)\d|7(00[378]|97\d))\d{5})$', '^\d{10}$'),
  ('JM', '876 210 1234', '^(([58]\d\d|658|900)\d{7})$', '^\d{9}$'),
  ('JO', '7 9012 3456', '^((([2689]|7\d)\d|32|427|53)\d{6})$', null),
  ('JP', '90 1234 5678', '^(00[1-9]\d{6,14}|[25-9]\d{9}|(00|[1-9]\d\d)\d{6})$', '^T?\d{13}$'),
  ('KE', '712 123456', '^(([17]\d\d|900)\d{6}|(2|80)0\d{6,7}|[4-6]\d{6,8})$', '^[A-Z]\d{9}[A-Z]$'),
  ('KG', '700 123 456', '^(8\d{9}|[235-9]\d{8})$', '^\d{14}$'),
  ('KH', '91 234 567', '^(1\d{9}|[1-9]\d{7,8})$', '^\d{13}$'),
  ('KI', '72001234', '^(([37]\d|6[0-79])\d{6}|([2-48]\d|50)\d{3})$', null),
  ('KM', '321 23 45', '^(7[4-7]\d{5}|[34]\d{6})$', null),
  ('KN', '869 765 2917', '^(869(2(29|36)|302|4(6[015-9]|70)|56[5-7])\d{4}|869(48[89]|55[6-8]|66\d|76[02-7])\d{4})$', null),
  ('KP', '192 123 4567', '^(((195|2)\d|3[19]|4[159]|5[37]|6[17]|7[39]|85)\d{6}|19[1-3]\d{7})$', null),
  ('KR', '10 2000 0000', '^(00[1-9]\d{8,11}|([12]|5\d{3})\d{7}|[13-6]\d{9}|([1-6]\d|80)\d{7}|[3-6]\d{4,5}|(00|7)0\d{8})$', '^\d{10}$'),
  ('KW', '500 12345', '^(18\d{5}|([2569]\d|41)\d{6})$', '^\d{6}$'),
  ('KY', '345 323 1234', '^((345|[58]\d\d|900)\d{7})$', null),
  ('KZ', '771 000 9998', '^(8\d{13}|[78]\d{9})$', '^\d{12}$'),
  ('LA', '20 23 123 456', '^((2[13]|[35-7][14]|41|8[1468])\d{6}|208[78]\d{6}|(20[23579]|30)\d{7})$', '^\d{12}$'),
  ('LB', '71 123 456', '^([27-9]\d{7}|[13-9]\d{6})$', '^\d{4,8}(601)?$'),
  ('LC', '758 284 5678', '^(([58]\d\d|758|900)\d{7})$', '^\d{1,6}$'),
  ('LI', '660 234 567', '^([68]\d{8}|([2378]\d|90)\d{5})$', '^\d{5}$'),
  ('LK', '71 234 5678', '^([1-9]\d{8})$', '^\d{13}$'),
  ('LR', '77 012 3456', '^(2\d{7}|(((22|33)0|555|7(6[01]|7\d)|88\d)\d|4(240|[67]))\d{5}|[56]\d{6})$', '^\d{9}$'),
  ('LS', '5012 3456', '^(2\d{7}|[56]\d{7})$', '^\d{10}$'),
  ('LT', '612 34567', '^((3[1478]|4[124-6]|52)\d{6}|6\d{7})$', '^(LT)?(\d{9}|\d{12})$'),
  ('LU', '628 123 456', '^(35[013-9]\d{4,8}|6\d{8}|35\d{2,4}|([2457-9]\d|3[0-46-9])\d{2,9})$', '^(LU)?\d{8}$'),
  ('LV', '21 234 567', '^(6\d{7}|2333[0-8]\d{3}|2([0-24-9]\d\d|3(0[07]|[14-9]\d|2[02-9]|3[0-24-9]))\d{4})$', '^(LV)?\d{11}$'),
  ('LY', '91 2345678', '^([2-9]\d{8})$', null),
  ('MA', '6 50 12 34 56', '^([5-8]\d{8})$', '^\d{8}$'),
  ('MC', '6 12 34 56 78', '^((870|9[2-47-9]\d)\d{5}|4([46]\d|5[1-9])\d{5}|(3|[67]\d)\d{7})$', '^(FR)?\d{11}$'),
  ('MD', '621 12 345', '^(((2[1-9]|3[1-79])\d|5(33|5[257]))\d{5}|562\d{5}|(6\d|7[16-9])\d{6})$', '^\d{7}$'),
  ('ME', '60 123 456', '^((20[2-8]|3([0-2][2-7]|3[24-7])|4(0[2-467]|1[2467])|5(0[2467]|1[24-7]|2[2-467]))\d{5}|6([07-9]\d|3[024]|6[0-25])\d{5})$', '^\d{8}$'),
  ('MF', '690 00 12 34', '^((59(0([0-589]\d|6[0-689]|7[07-9])|87\d)|80[6-9]\d\d)\d{4}|(69(0\d\d|1(2[2-9]|3[0-5]))|7090[0-4])\d{4})$', '^\d{9}$'),
  ('MG', '32 12 345 67', '^(2072[29]\d{4}|20(2\d|4[47]|5[3467]|6[279]|7[356]|8[268]|9[2457])\d{5}|3[2-9]\d{7})$', '^\d{10}$'),
  ('MH', '235 1234', '^((247|528|625)\d{4}|((23|54)5|329|45[35-8])\d{4})$', '^\d{5}04$'),
  ('MK', '72 345 678', '^([2-578]\d{7})$', '^(MK)?\d{13}$'),
  ('ML', '65 01 23 45', '^(2(07[0-8]|12[67])\d{4}|(2(02|1[4-689])|4(0[0-4]|4[1-69]))\d{5}|2(0(01|79)|17\d)\d{4}|(5[0-3]|[679]\d|8[2-59])\d{6})$', '^\d{9}[A-Z]$'),
  ('MM', '9 212 3456', '^(1\d{5,7}|95\d{6}|([4-7]|9[0-46-9])\d{6,8}|(2|8\d)\d{5,8})$', '^\d{9}$'),
  ('MN', '8812 3456', '^([12]\d{7,9}|[5-9]\d{7})$', '^\d{7}$'),
  ('MO', '6612 3456', '^((28[2-9]|8(11|[2-57-9]\d))\d{5}|6800[0-79]\d{3}|6([235]\d\d|6(0[0-5]|[1-9]\d)|8(0[1-9]|[14-8]\d|2[5-9]|[39][0-4]))\d{4})$', '^\d{8}$'),
  ('MP', '670 234 5678', '^(670(2(3[3-7]|56|8[4-8])|32[1-38]|4(33|8[348])|5(32|55|88)|6(64|70|82)|78[3589]|8[3-9]8|989)\d{4})$', '^\d{9}$'),
  ('MQ', '696 20 12 34', '^((59(6([03-7]\d|1[05]|2[7-9]|8[0-39]|9[04-9])|89\d)|80[6-9]\d\d|9(477[6-9]|767[4589]))\d{4}|(69[67]\d\d|7091[0-3])\d{4})$', '^\d{9}$'),
  ('MR', '22 12 34 56', '^((25[08]|35\d|45[1-7])\d{5}|([2-4][0-46-9]|77)\d{6})$', '^\d{8}$'),
  ('MS', '664 492 3456', '^(6644(1[0-3]|91)\d{4}|664(3(49|9[1-6])|49[2-6])\d{4})$', null),
  ('MT', '9696 1234', '^(20(3[1-4]|6[059])\d{4}|2(0[19]|[1-357]\d|60)\d{5}|(7(210|[79]\d\d)|9([29]\d\d|69[67]|8(1[1-3]|89|97)))\d{4})$', '^(MT)?\d{8}$'),
  ('MU', '5251 2345', '^(([57]|8\d\d)\d{7}|[2-468]\d{6})$', '^(VAT)?\d{8}$'),
  ('MV', '771 2345', '^((3(0[0-4]|3[0-59])|6([58][024689]|6[024-68]|7[02468]))\d{4}|(46[46]|[79]\d\d)\d{4})$', '^\d{7}[A-Z]{3}\d{3}$'),
  ('MW', '991 23 45 67', '^(1[2-9]\d{5}|111\d{6}|(2[12]|31|77|[89][89])\d{7})$', '^\d{8}$'),
  ('MX', '222 123 4567', '^([2-9]\d{9})$', '^[A-Z&]{3,4}[0-9]{6}[0-9A-Z]{3}$'),
  ('MY', '12 345 6789', '^(1\d{8,9}|(3\d|[4-9])\d{7})$', '^[A-Z]{1,2}\d{10,11}$'),
  ('MZ', '82 123 4567', '^(2([1346]\d|5[0-2]|[78][12]|93)\d{5}|8[2-9]\d{7})$', '^\d{9}$'),
  ('NA', '81 123 4567', '^([68]\d{7,8})$', '^\d{8,9}$'),
  ('NC', '75 12 34', '^((2[03-9]|3[0-5]|4[1-7]|88)\d{4}|([579]\d|8[0-79])\d{4})$', '^\d{7}$'),
  ('NE', '93 12 34 56', '^(2(0(20|3[1-8]|4[13-5]|5[14]|6[14578]|7[1-578])|1(4[145]|5[14]|6[14-68]|7[169]|88))\d{4}|(23|7[0467]|[89]\d)\d{6})$', null),
  ('NF', '3 81234', '^((1(06|17|28|39)|3[0-2]\d)\d{3}|(14|3[58])\d{4})$', '^\d{11}$'),
  ('NG', '802 123 4567', '^((20|9\d)\d{8}|[78]\d{9,13})$', '^\d{13}$'),
  ('NI', '8123 4567', '^(2\d{7}|(5(5[0-7]|[78]\d)|6(20|3[035]|4[045]|5[05]|77|8[1-9]|9[059])|(7[5-8]|8\d)\d)\d{5})$', '^[0-9A-Z][0-9]{13}$'),
  ('NL', '6 12345678', '^(([124-7]\d\d|3([02-9]\d|1[0-8]))\d{6}|8\d{6,9}|9\d{6,10}|1\d{4,5})$', '^(NL)?[0-9]{9}B[0-9]{2}$'),
  ('NO', '40 61 23 45', '^((2[1-4]|3[1-3578]|5[1-35-7]|6[1-46-9]|7[0-8])\d{6}|45([0-24-9]\d|3[0-57-9])\d{4}|(4[016-8]|9\d)\d{6})$', '^(NO)?[0-9]{9}(MVA)?$'),
  ('NP', '984 1234567', '^((1\d|9)\d{9}|[1-9]\d{7})$', '^\d{9}$'),
  ('NR', '555 1234', '^(444\d{4}|(222|55[3-9]|666|777|8\d\d|999)\d{4})$', '^\d{9}$'),
  ('NU', '888 4012', '^([47]\d{3}|([56]|888[1-9])\d{3})$', null),
  ('NZ', '21 123 4567', '^(240\d{5}|(3[2-79]|[49][2-9]|6[235-9]|7[2-57-9])\d{6}|2([0-27-9]\d|6)\d{6,7}|2(1\d|75)\d{5})$', '^\d{8,9}$'),
  ('OM', '9212 3456', '^(2[1-6]\d{6}|(1505|90[1-9]\d)\d{4}|(7[124-9]|9[1-9])\d{6})$', '^(OM)?\d{10}$'),
  ('PA', '6123 4567', '^((00800|8\d{3})\d{6}|[68]\d{7}|[1-57-9]\d{6})$', null),
  ('PE', '912 345 678', '^(([14-8]|9\d)\d{7})$', '^\d{11}$'),
  ('PF', '87 12 34 56', '^(4(0[4-689]|9[4-68])\d{5}|8[7-9]\d{6})$', '^[0-9A-Z]{6}$'),
  ('PG', '7012 3456', '^(((3[0-2]|4[257]|5[34]|9[78])\d|64[1-9]|85[02-46-9])\d{4}|(7\d|8[1-58])\d{6})$', '^\d{9}$'),
  ('PH', '905 123 4567', '^(([2-7]|9\d)\d{8}|2\d{5}|(1800|8)\d{7,9})$', '^\d{9,14}$'),
  ('PK', '301 2345678', '^(122\d{6}|[24-8]\d{10,11}|9([013-9]\d{8,10}|2(1\d\d|2([06-8]\d|1[01]))\d{7})|([2-8]\d{3}|92([0-7]\d|8[1-9]))\d{6}|[24-9]\d{8}|[89]\d{7})$', '^\d{7,8}$'),
  ('PL', '512 345 678', '^((6|8\d\d)\d{7}|[1-9]\d{6}(\d{2})?|[26]\d{5})$', '^(PL)?\d{10}$'),
  ('PM', '55 12 34', '^(80[6-9]\d{6}|([236-9]\d|4[1-35-9]|5[0-47-9])\d{4}|708(4[0-5]|5[0-6])\d{4}|([236-9]\d|4[02-489]|5[02-9])\d{4})$', '^\d{9}$'),
  ('PN', '21 123 4567', '^(240\d{5}|(3[2-79]|[49][2-9]|6[235-9]|7[2-57-9])\d{6}|2([0-27-9]\d|6)\d{6,7}|2(1\d|75)\d{5})$', null),
  ('PR', '787 234 5678', '^((787|939)[2-9]\d{6})$', '^\d{9}$'),
  ('PS', '599 123 456', '^((22[2-47-9]|42[45]|82[014-68]|92[3569])\d{5}|5[69]\d{7})$', '^\d{9}$'),
  ('PT', '912 345 678', '^(1693\d{5}|([26-9]\d|30)\d{7})$', '^(PT)?\d{9}$'),
  ('PW', '620 1234', '^(([24-8]\d\d|345|900)\d{4})$', null),
  ('PY', '961 456789', '^([36-8]\d{5,8}|4\d{6,8}|59\d{6}|9\d{5,10}|(2\d|5[0-8])\d{6,7})$', '^\d{6,9}$'),
  ('QA', '3312 3456', '^(4(([014]\d\d|999)\d|2022)\d{3}|[35-7]\d{7})$', '^\d{10}$'),
  ('RE', '692 12 34 56', '^(709\d{6}|(26|[689]\d)\d{7})$', '^\d{9}$'),
  ('RO', '712 034 567', '^([23][13-6]\d{7}|(2(19\d|[3-6]\d9)|31\d\d)\d\d|7020\d{5}|7(0[013-9]|1[0-3]|[2-7]\d|8[03-8]|9[0-39])\d{6})$', '^(RO)?\d{2,10}$'),
  ('RS', '60 1234567', '^((11[1-9]\d|(2[389]|39)(0[2-9]|[2-9]\d))\d{3,8}|(1[02-9]|2[0-24-7]|3[0-8])[2-9]\d{4,9}|6([0-689]|7\d)\d{6,7})$', '^\d{9}$'),
  ('RU', '912 345 67 89', '^(8\d{13}|[347-9]\d{9})$', '^(\d{10}|\d{12})$'),
  ('RW', '720 123 456', '^((06|2[23568]\d)\d{6}|7[237-9]\d{7})$', '^\d{9}$'),
  ('SA', '51 234 5678', '^(1(1\d|2[24-8]|3[35-8]|4[3-68]|6[2-5]|7[235-7])\d{6}|579[0-8]\d{5}|5([013-689]\d|7[0-8])\d{6})$', '^3[0-9]{13}3$'),
  ('SB', '74 21234', '^((1[4-79]|[23]\d|4[0-2]|5[03]|6[0-37])\d{3}|(48|99[0-8]\d)\d{3}|(6[89]|7[1-9]|8[4-9]|9[0-8])\d{5})$', null),
  ('SC', '2 510 123', '^(4[2-46]\d{5}|2[125-8]\d{5})$', '^\d{9}$'),
  ('SD', '91 123 1234', '^(1(5\d|8[35-7])\d{6}|(1[0-2]|9[0-3569])\d{7})$', null),
  ('SE', '70 123 45 67', '^(([26]\d\d|9)\d{9}|[1-9]\d{8}|[1-689]\d{7}|[1-4689]\d{6}|2\d{5})$', '^(SE)?\d{12}$'),
  ('SG', '8123 4567', '^(662[0-24-9]\d{4}|6([0-578]\d|6[013-57-9]|9[0-35-9])\d{5}|80[1-9]\d{5}|(8[1-9]|9[0-8])\d{6})$', '^[0-9A-Z]{9,10}$'),
  ('SH', '51234', '^(2([0-57-9]\d|6[4-9])\d\d|[569]\d{4})$', null),
  ('SI', '31 234 567', '^(([1-357][2-8]|4[24-8])\d{6}|65([178]\d|5[56]|6[01])\d{4}|([37][01]|4[013]|51|6[489])\d{6})$', '^(SI)?\d{8}$'),
  ('SJ', '41 23 45 67', '^(79\d{6}|45([0-24-9]\d|3[0-57-9])\d{4}|(4[016-8]|9\d)\d{6})$', '^\d{9}$'),
  ('SK', '912 123 456', '^([2-689]\d{8}|[2-59]\d{6}|[2-5]\d{5})$', '^(SK)?\d{10}$'),
  ('SL', '25 123456', '^(22[2-4][2-9]\d{4}|(25|3[0-5]|66|7\d|8[08]|9[09])\d{6})$', '^\d{7,8}$'),
  ('SM', '66 66 12 12', '^(0549(8[0157-9]|9\d)\d{4}|6[16]\d{6})$', '^(SM)?\d{5}$'),
  ('SN', '70 123 45 67', '^(3([026]\d|3[89])\d{6}|7([015-9]\d|21)\d{6})$', '^\d{7}[0-9A-Z]{3}$'),
  ('SO', '7 1123456', '^([346-9]\d{8}|[12679]\d{7}|[1-5]\d{6}|[1348]\d{5})$', '^[0-9A-Z]{12}$'),
  ('SR', '741 2345', '^((2[1-3]|3[0-7]|4\d|5[2-578])\d{4}|(6[08]|7[1-79]|8[1-9])\d{5})$', '^\d{10}$'),
  ('SS', '977 123 456', '^(1[89]\d{7}|(12|9[1257-9])\d{7})$', null),
  ('ST', '981 2345', '^(22\d{5}|900[5-9]\d{3}|9(0[1-9]|[89]\d)\d{4})$', '^\d{9}$'),
  ('SV', '7012 3456', '^(2(79(0[0347-9]|[1-9]\d)|89(0[024589]|[1-9]\d))\d{3}|2([1-69]\d|[78][0-8])\d{5}|[5-7]\d{7})$', '^\d{14}$'),
  ('SX', '721 520 5678', '^(7215(4[2-8]|8[39]|9[056])\d{4}|7215(1[02]|2\d|5[034679]|8[0-24-8])\d{4})$', null),
  ('SY', '944 567 890', '^((1([1478]\d|[2356])|21\d|3([13]\d|4)|4[134]|5[1-3])\d{6}|2[1-5]\d{6}|(50|9[03-689])\d{7})$', null),
  ('SZ', '7612 3456', '^([23][2-5]\d{6}|7[5-9]\d{6})$', '^\d{9}$'),
  ('TC', '649 231 1234', '^(649(266|712|9(4\d|50))\d{4}|649(2(3[129]|4[1-79])|3\d\d|4[34][1-3])\d{4})$', null),
  ('TD', '63 01 23 45', '^(22([37-9]0|5[0-5]|6[89])\d{4}|(3[01]|[69]\d|77|8[5-7])\d{6})$', '^\d{7}[A-Z]$'),
  ('TG', '90 11 23 45', '^(2(2[2-7]|3[23]|4[45]|55|6[67]|77)\d{5}|(7[0-389]|9[0-36-9])\d{6})$', null),
  ('TH', '81 234 5678', '^((1[0689]|2\d|3[2-9]|4[2-5]|5[2-6]|7[3-7])\d{6}|((14|[89]\d)\d\d|6([1-6]\d\d|7(1[0-8]|2[4-7]|3[1-6])))\d{5})$', '^\d{13}$'),
  ('TJ', '91 712 3456', '^(([0-57-9]\d|66)\d{7})$', '^\d{9}$'),
  ('TK', '7290', '^((2[2-4]|[34]\d)\d{2,5}|7[2-4]\d{2,5})$', null),
  ('TL', '7721 2345', '^((2[1-5]|3[1-9]|4[1-4])\d{5}|7[2-8]\d{6})$', null),
  ('TM', '66 123456', '^((1(2\d|3[1-9])|2(22|4[0-35-8])|3(22|4[03-9])|4(22|3[128]|4\d|6[15])|5(22|5[7-9]|6[014-689]))\d{5}|(6\d|7[12])\d{6})$', null),
  ('TN', '20 123 456', '^(81200\d{3}|(3[0-2]|7\d)\d{6}|3(001|[12]40)\d{4}|(([259]\d|4[0-8])\d|3(1[1-35]|6[0-4]|91))\d{5})$', '^\d{7}[A-Z]([A-Z]{2}[0-9]{3})?$'),
  ('TO', '771 5123', '^((2\d|3[0-8]|4[0-4]|50|6[09]|7[0-24-69]|8[05])\d{3}|(5(4[0-5]|5[4-6])|6([09]\d|3[02]|8[15-9])|(7\d|8[46-9])\d|999)\d{4})$', null),
  ('TR', '501 234 56 78', '^(4\d{6}|8\d{11,12}|([2-58]\d\d|900)\d{7})$', '^\d{10}$'),
  ('TT', '868 291 1234', '^(([58]\d\d|900)\d{7})$', '^\d{10}$'),
  ('TV', '90 1234', '^(2[02-9]\d{3}|(7[01]\d|90)\d{4})$', null),
  ('TW', '912 345 678', '^((00801|[2-689]\d\d)\d{6}|7\d{9,10}|[2-8]\d{7}|2\d{6})$', '^\d{8}$'),
  ('TZ', '621 234 567', '^(2[2-8]\d{7}|(6[0-35-9]|7\d)\d{7})$', '^\d{8}[A-Z]$'),
  ('UA', '50 123 4567', '^((3[1-8]|4[13-8]|5[1-7]|6[12459])\d{7}|790\d{6}|(39|50|6[36-8]|7[1-357]|9[1-9])\d{7})$', '^(\d{8}|\d{10})$'),
  ('UG', '712 345678', '^(800\d{6}|([29]0|[347]\d)\d{7})$', '^\d{10}$'),
  ('UM', null, null, '^\d{9}$'),
  ('US', '201 555 0123', '^([2-9]\d{9}|3\d{6})$', '^\d{9}$'),
  ('UY', '94 231 234', '^((1(770|9(20|[89]7))|(2\d|4[2-7])\d\d)\d{4}|9[1-9]\d{6})$', '^\d{12}$'),
  ('UZ', '91 234 56 78', '^((20|33|[5-9]\d)\d{7})$', '^\d{9}$'),
  ('VA', '312 345 6789', '^(06698\d{1,6}|3[1-9]\d{8}|3[2-9]\d{7})$', null),
  ('VC', '784 430 1234', '^(([58]\d\d|784|900)\d{7})$', null),
  ('VE', '412 1234567', '^((2(12|3[457-9]|[467]\d|[58][1-9]|9[1-6])|[4-6]00)\d{7}|4(1[24-8]|2[246])\d{7})$', '^[A-Z]\d{9}$'),
  ('VG', '284 300 1234', '^((284|[58]\d\d|900)\d{7})$', null),
  ('VI', '340 642 1234', '^([58]\d{9}|(34|90)0\d{7})$', '^\d{9}$'),
  ('VN', '912 345 678', '^([12]\d{9}|[135-9]\d{8}|[16]\d{6,7}|7\d{6})$', '^(\d{10}|\d{13})$'),
  ('VU', '591 2345', '^((38[0-8]|48[4-9])\d\d|(2[02-9]|3[4-7]|88)\d{3}|([58]\d|7[0-7])\d{5})$', '^\d{6}$'),
  ('WF', '82 12 34', '^(72\d{4}|(72|8[23])\d{4})$', null),
  ('WS', '72 12345', '^(6[1-9]\d{3}|([2-5]|60)\d{4}|(7[1-35-8]|8([3-7]|9\d{3}))\d{5})$', null),
  ('YE', '712 345 678', '^(78[0-7]\d{4}|17\d{6}|([12][2-68]|3[2358]|4[2-58]|5[2-6]|6[3-58]|7[24-6])\d{5}|7[0-378]\d{7})$', null),
  ('YT', '639 01 23 45', '^(26(89\d|9(0[0-467]|15|5[0-4]|6\d|[78]0))\d{4}|(639(0[0-79]|1[019]|[267]\d|3[09]|40|5[05-9]|9[04-79])|7093[5-7])\d{4})$', '^\d{9}$'),
  ('ZA', '71 123 4567', '^([1-79]\d{8}|8\d{4,9})$', '^\d{10}$'),
  ('ZM', '95 5123456', '^(21[1-8]\d{6}|([59][5-8]|7[5-9])\d{7})$', '^\d{10}$'),
  ('ZW', '71 234 5678', '^(8\d{6}(\d{3})?|[235-8]\d{8})$', '^\d{10}$')
)
update md.cnt c set phone_format = coalesce(c.phone_format, v.phone_format), phone_pattern = coalesce(c.phone_pattern, v.phone_pattern),
       tax_id_pattern = coalesce(c.tax_id_pattern, v.tax_id_pattern)
  from v where c.cnt_code = v.code and c.cnt_name is not null;

-- 2. What the person asks for
alter table public.organization_signups
  add column if not exists phone_country text,
  add column if not exists requested_role text check (requested_role in ('LM', 'LD')),
  add column if not exists extra_orgs jsonb not null default '[]'::jsonb check (jsonb_typeof(extra_orgs) = 'array');
comment on column public.organization_signups.phone_country is 'Country (ISO 3166-1 alpha-2) whose dial prefix the person chose for the phone number.';
comment on column public.organization_signups.requested_role is 'Function the person asked for: LM = Logistics Manager of one organization, LD = Logistics Director of several. A request only: the Portal Super Admin assigns the role.';
comment on column public.organization_signups.extra_orgs is 'Further organizations a Logistics Director listed. They are created when the Portal Super Admin assigns the role.';

-- 3. Checks
create or replace function public.fn_phone_full(p_country text, p_phone text)
returns text language plpgsql stable security definer set search_path to 'public' as $function$
-- '+' and all digits when the number fits the country (md.cnt.phone_pattern), otherwise null
declare v_raw text := btrim(translate(coalesce(p_phone, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789')); d text; cc text; area text; pat text; dial text; x text;
begin
  select dial_prefix, phone_pattern into dial, pat from md.cnt where cnt_code = p_country and active and cnt_name is not null limit 1;
  if dial is null then return null; end if;
  cc := regexp_replace(split_part(dial, ' ', 1), '[^0-9]', '', 'g');
  area := case when dial like '%,%' then '' else regexp_replace(split_part(dial, ' ', 2), '[^0-9]', '', 'g') end;
  if v_raw ~ '[^0-9 ()./+-]' then return null; end if;
  d := regexp_replace(v_raw, '[^0-9]', '', 'g');
  if v_raw like '+%' or d like '00%' then
    d := regexp_replace(d, '^00', '');
    if d not like cc || '%' then return null; end if;
    d := substr(d, length(cc) + 1);
  end if;
  foreach x in array array[d, area || d, regexp_replace(d, case cc when '1' then '^1' when '7' then '^8' when '36' then '^06' else '^0' end, '')] loop
    if x ~ coalesce(pat, '^[0-9]{4,12}$') then return '+' || cc || x; end if;
  end loop;
  return null;
end $function$;

create or replace function public.fn_signup_tax_problem(p_country text, p_tax text)
returns text language plpgsql stable security definer set search_path to 'public' as $function$
-- MISSING = the tax ID is needed, FORMAT = it does not look like the ones of this country (a warning), null = fine
declare n text := public.md_norm_tax(p_tax); f text; pat text;
begin
  select tax_id_format, tax_id_pattern into f, pat from md.cnt where cnt_code = p_country and active and cnt_name is not null limit 1;
  if n is null and f like 'No tax number%' then return null; end if;
  if n like 'TMP%' then return 'MISSING'; end if;
  if n ~ pat then return null; end if;
  if length(coalesce(n, '')) < 5 then return 'MISSING'; end if;
  return case when pat is not null then 'FORMAT' end;
end $function$;

create or replace function public.fn_signup_match(p_country text, p_tax text, p_name text, p_name_local text, out company uuid, out why text)
language plpgsql stable security definer set search_path to 'public' as $function$
-- The organization that already has this tax ID or name
declare v_key text := public.fn_signup_name_key(p_name);
begin
  select x into company from core.orgs_by_tax(p_country, p_tax) x limit 1;
  if company is not null then why := 'TAX'; return; end if;
  select o.company_id into company from core.organizations o
   where v_key is not null and (public.fn_signup_name_key(o.legal_name_en) = v_key or public.fn_signup_name_key(o.legal_name_ar) = v_key
      or public.fn_signup_name_key(o.legal_name_ar) = public.fn_signup_name_key(p_name_local)) limit 1;
  if company is not null then why := 'NAME'; end if;
end $function$;

create or replace function public.fn_signup_countries(p_lang text default 'en')
returns jsonb language sql stable security definer set search_path to 'public' as $function$
-- Countries of the registration form, from Master Data list CNT, in the language of the person
  select coalesce(jsonb_agg(jsonb_build_object('code', c.cnt_code, 'name', coalesce(to_jsonb(n) ->> l.col, c.cnt_name), 'dial', c.dial_prefix,
      'phone_format', c.phone_format, 'tax_format', coalesce(to_jsonb(f) ->> l.col, c.tax_id_format),
      'no_tax', coalesce(c.tax_id_format like 'No tax number%', false), 'flag', c.flag_small) order by c.cnt_name), '[]'::jsonb)
    from md.cnt c
    cross join (select lower(replace(coalesce(p_lang, 'en'), '-', '_')) col) l
    left join name_translations n on n.en = c.cnt_name
    left join name_translations f on f.en = c.tax_id_format
   where c.active and c.cnt_name is not null
$function$;

-- 4. Registration functions
create or replace function public.fn_signup_me()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare s organization_signups; u users; a record;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into u from users where id = auth.uid();
  select * into s from organization_signups where user_id = auth.uid();
  select email, raw_user_meta_data->>'full_name' fn, raw_user_meta_data->>'name' nm into a from auth.users where id = auth.uid();
  return jsonb_build_object(
    'state', case when u.id is not null then 'member' when s.id is null then 'new' else lower(s.status) end,
    'awaiting_role', coalesce(u.portal_role = 'stakeholder_user' and s.status = 'ACTIVE', false),
    'email', a.email,
    'full_name', coalesce(nullif(s.full_name, ''), a.fn, a.nm, ''),
    'phone', s.phone, 'phone_country', s.phone_country, 'requested_role', s.requested_role, 'extra_orgs', coalesce(s.extra_orgs, '[]'::jsonb),
    'job_title', s.job_title, 'language', s.language,
    'company_name', s.company_name, 'company_name_local', s.company_name_local, 'country_code', s.country_code,
    'tax_id', s.tax_id, 'city', s.city, 'address', s.address, 'website', s.website,
    'modules', coalesce(to_jsonb(s.modules), '[]'::jsonb),
    -- one entry per organization, the first one first: null, FORMAT (a warning) or MISSING
    'tax_problems', (select jsonb_agg(public.fn_signup_tax_problem(o.cc, o.tx) order by o.n)
       from (select 0 n, s.country_code cc, s.tax_id tx
             union all select n, x->>'country_code', x->>'tax_id' from jsonb_array_elements(coalesce(s.extra_orgs, '[]'::jsonb)) with ordinality e(x, n)) o),
    'reason', case when s.status in ('INFO','REJECTED') then s.reason end);
end $function$;

create or replace function public.fn_signup_save(p jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_mail text; s organization_signups; v_phone text; v_extra jsonb; o jsonb; f text;
  t text[] := array['full_name','phone','job_title','company_name','company_name_local','tax_id','city','address','website'];
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from users where id = auth.uid()) then raise exception 'You already belong to an organization'; end if;
  select email into v_mail from auth.users where id = auth.uid() and email_confirmed_at is not null and not coalesce(is_anonymous, false);
  if v_mail is null then raise exception 'Confirm your e-mail first'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Nothing to save'; end if;
  if p ? 'extra_orgs' and (jsonb_typeof(p->'extra_orgs') is distinct from 'array' or jsonb_array_length(p->'extra_orgs') > 19) then
    raise exception 'You can register up to 20 organizations at once'; end if;
  for o in select p union all select x from jsonb_array_elements(coalesce(p->'extra_orgs', '[]'::jsonb)) x loop
    foreach f in array t loop
      if length(coalesce(o->>f, '')) > 300 then raise exception 'One of the fields is too long'; end if;
    end loop;
    if coalesce(o->>'country_code', '') <> '' and not exists (select 1 from countries where code = o->>'country_code') then
      raise exception 'Choose a country from the list'; end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'company_name', nullif(btrim(x->>'company_name'), ''), 'company_name_local', nullif(btrim(x->>'company_name_local'), ''),
      'country_code', nullif(x->>'country_code', ''), 'tax_id', nullif(btrim(x->>'tax_id'), ''), 'city', nullif(btrim(x->>'city'), ''),
      'address', nullif(btrim(x->>'address'), ''), 'website', nullif(btrim(x->>'website'), ''))) order by n), '[]'::jsonb)
    into v_extra from jsonb_array_elements(coalesce(p->'extra_orgs', '[]'::jsonb)) with ordinality e(x, n);
  v_phone := nullif(btrim(p->>'phone'), '');
  if v_phone is not null and coalesce(p->>'phone_country', '') <> '' then
    v_phone := public.fn_phone_full(p->>'phone_country', v_phone);
    if v_phone is null then raise exception 'This phone number does not fit the chosen country'; end if;
  end if;
  insert into organization_signups (user_id, email) values (auth.uid(), v_mail) on conflict (user_id) do nothing;
  select * into s from organization_signups where user_id = auth.uid() for update;
  if s.status not in ('DRAFT','INFO') then raise exception 'Your registration was already sent'; end if;
  update organization_signups set
    email = v_mail,
    full_name = case when p ? 'full_name' then btrim(coalesce(p->>'full_name', '')) else full_name end,
    phone = case when p ? 'phone' then v_phone else phone end,
    phone_country = case when p ? 'phone' then nullif(p->>'phone_country', '') else phone_country end,
    requested_role = case when p->>'requested_role' in ('LM','LD') then p->>'requested_role' else requested_role end,
    extra_orgs = case when p->>'requested_role' = 'LM' then '[]'::jsonb when p ? 'extra_orgs' then v_extra else extra_orgs end,
    job_title = case when p ? 'job_title' then nullif(btrim(p->>'job_title'), '') else job_title end,
    language = case when exists (select 1 from languages where code = p->>'language') then p->>'language' else language end,
    company_name = case when p ? 'company_name' then nullif(btrim(p->>'company_name'), '') else company_name end,
    company_name_local = case when p ? 'company_name_local' then nullif(btrim(p->>'company_name_local'), '') else company_name_local end,
    country_code = case when p ? 'country_code' then nullif(p->>'country_code', '') else country_code end,
    tax_id = case when p ? 'tax_id' then nullif(btrim(p->>'tax_id'), '') else tax_id end,
    city = case when p ? 'city' then nullif(btrim(p->>'city'), '') else city end,
    address = case when p ? 'address' then nullif(btrim(p->>'address'), '') else address end,
    website = case when p ? 'website' then nullif(btrim(p->>'website'), '') else website end,
    modules = case when jsonb_typeof(p->'modules') = 'array'
      then array(select distinct x from jsonb_array_elements_text(p->'modules') x
                 where x in ('FIN','FOU','LIN','LOU','TAD','DRW','FZN','SCZ','EDF','WMS')) else modules end
  where id = s.id;
  return public.fn_signup_me();
end $function$;

create or replace function public.fn_signup_submit()
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare s organization_signups; v_match uuid; v_hold text; o record;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into s from organization_signups where user_id = auth.uid() for update;
  if s.id is null then raise exception 'Fill in your organization first'; end if;
  if s.status not in ('DRAFT','INFO') then return public.fn_signup_me(); end if;
  if length(s.full_name) < 3 then raise exception 'Enter your full name'; end if;
  if s.phone is null then raise exception 'Enter your phone number'; end if;
  for o in select s.company_name nm, s.country_code cc, s.tax_id tx
           union all select x->>'company_name', x->>'country_code', x->>'tax_id' from jsonb_array_elements(s.extra_orgs) x loop
    if length(coalesce(o.nm, '')) < 2 then raise exception 'Enter the organization name'; end if;
    if o.cc is null then raise exception 'Choose the country'; end if;
    if public.fn_signup_tax_problem(o.cc, o.tx) = 'MISSING' then raise exception 'Enter the organization Tax ID'; end if;
  end loop;
  if exists (select 1 from (select s.company_name nm, s.country_code cc, s.tax_id tx
                            union all select x->>'company_name', x->>'country_code', x->>'tax_id' from jsonb_array_elements(s.extra_orgs) x) a
              group by a.cc, coalesce(public.md_norm_tax(a.tx), lower(a.nm)) having count(*) > 1) then
    raise exception 'The same organization is listed twice'; end if;
  perform pg_advisory_xact_lock(hashtextextended('company_signup', 7));
  select company, why into v_match, v_hold from public.fn_signup_match(s.country_code, s.tax_id, s.company_name, s.company_name_local);
  if v_hold is null and (select count(*) from organization_signups where submitted_at > now() - interval '1 day' and status in ('ACTIVE','DONE')) >= 30 then
    v_hold := 'LIMIT'; end if;
  update organization_signups set submitted_at = now(), terms_at = now(), reason = null, match_company = v_match, hold_reason = v_hold,
    status = case when v_hold is null then status else 'HELD' end where id = s.id;
  if v_hold is null then perform public.fn_signup_activate(s.id, null); end if;
  return public.fn_signup_me();
end $function$;

create or replace function public.fn_signup_extra_create(p_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
-- Creates the further organizations of a new Logistics Director and gives the person access to them. One that already exists is never
-- linked: its name comes back, and the Portal Super Admin decides.
declare s organization_signups; x jsonb; v_co uuid; v_skip jsonb := '[]'::jsonb;
begin
  select * into s from organization_signups where id = p_id;
  perform pg_advisory_xact_lock(hashtextextended('company_signup', 7));
  for x in select e from jsonb_array_elements(s.extra_orgs) e loop
    if (public.fn_signup_match(x->>'country_code', x->>'tax_id', x->>'company_name', x->>'company_name_local')).company is not null then
      v_skip := v_skip || jsonb_build_array(x->>'company_name'); continue; end if;
    v_co := core.org_create(x->>'company_name', x->>'tax_id', x->>'country_code', x->>'company_name_local', null, s.email::text, s.phone, false);
    insert into core.org_role (org_uid, role, source) select org_uid, 'PCL', 'fn_signup_extra_create' from core.organizations where company_id = v_co
    on conflict (org_uid, role) do update set active = true;
    perform public.fn_seed_company_org(v_co);
    insert into director_organizations (user_id, tenant_id, granted_by, is_lm) values (s.user_id, v_co, auth.uid(), false)
    on conflict (user_id, tenant_id) do nothing;
  end loop;
  return v_skip;
end $function$;

create or replace function public.fn_signup_decide(p_id uuid, p_action text, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s organization_signups; v_acct text; v_reason text := nullif(btrim(coalesce(p_reason, '')), ''); v_lm text; v_skipped jsonb := '[]'::jsonb;
begin
  if not public.is_super_admin() then raise exception 'Only the Portal Super Admin can decide on new registrations'; end if;
  select * into s from organization_signups where id = p_id for update;
  if s.id is null then raise exception 'Registration not found'; end if;
  if length(coalesce(v_reason, '')) > 1000 then raise exception 'The reason is too long'; end if;
  if p_action in ('INFO','REJECT') and v_reason is null then raise exception 'Write a short reason. The person will see it'; end if;

  if s.status = 'HELD' and p_action = 'NEW' then
    perform public.fn_signup_activate(s.id, null);
  elsif s.status = 'HELD' and p_action = 'MATCH' then
    if s.match_company is null then raise exception 'There is no matching organization to use'; end if;
    v_acct := core.portal_account(s.match_company);
    if v_acct = 'platform' then raise exception 'Nobody can join the ByKonsol organization from a registration'; end if;
    if v_acct in ('partner','none') then perform public.fn_make_portal_company(s.match_company, 'client'); end if;
    perform public.fn_signup_activate(s.id, s.match_company);
  elsif s.status = 'HELD' and p_action = 'INFO' then
    update organization_signups set status = 'INFO', reason = v_reason where id = s.id;
  elsif s.status = 'HELD' and p_action = 'REJECT' then
    update organization_signups set status = 'REJECTED', reason = v_reason where id = s.id;
  elsif s.status = 'ACTIVE' and p_action = 'LM' then
    select full_name into v_lm from users where tenant_id = s.company_id and portal_role = 'logistics_manager' and is_active and id <> s.user_id limit 1;
    if v_lm is not null then raise exception 'This organization already has a Logistics Manager'; end if;
    perform public.fn_set_logistics_manager(s.company_id, s.user_id);
  elsif s.status = 'ACTIVE' and p_action = 'LD' then
    perform public.fn_director_make(s.user_id, true);
    v_skipped := public.fn_signup_extra_create(s.id);
  elsif s.status = 'ACTIVE' and p_action = 'USER' then
    update organization_signups set status = 'DONE' where id = s.id;
  elsif s.status = 'ACTIVE' and p_action = 'REJECT' then
    update organization_signups set status = 'REJECTED', reason = v_reason where id = s.id;
    update users set is_active = false where id = s.user_id;
    if not s.joined_existing and not exists (select 1 from users where tenant_id = s.company_id and is_active) then
      update core.organizations set is_active = false where company_id = s.company_id;
    end if;
    -- the app's /api/admin/signups route then bans the sign-in, which ends its sessions
  else
    raise exception 'This registration was already handled. Refresh the list';
  end if;
  update organization_signups set decided_by = auth.uid(), decided_at = now() where id = s.id;
  select * into s from organization_signups where id = p_id;
  return jsonb_build_object('status', s.status, 'user_id', s.user_id, 'email', s.email, 'full_name', s.full_name,
    'language', s.language, 'company', s.company_name, 'reason', s.reason, 'skipped', v_skipped);
end $function$;

create or replace function public.fn_signup_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_super_admin() then raise exception 'Only the Portal Super Admin can see new registrations'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'status', s.status, 'hold_reason', s.hold_reason, 'full_name', s.full_name, 'email', s.email, 'phone', s.phone,
      'job_title', s.job_title, 'language', s.language, 'company_name', s.company_name, 'company_name_local', s.company_name_local,
      'country_code', s.country_code, 'tax_id', s.tax_id, 'city', s.city, 'address', s.address, 'website', s.website, 'modules', s.modules,
      'company_id', s.company_id, 'joined_existing', s.joined_existing, 'submitted_at', s.submitted_at,
      'requested_role', s.requested_role, 'tax_fits', public.fn_signup_tax_problem(s.country_code, s.tax_id) is null,
      'extra_orgs', (select coalesce(jsonb_agg(x || jsonb_build_object('tax_fits', public.fn_signup_tax_problem(x->>'country_code', x->>'tax_id') is null,
          'exists', (select legal_name_en from core.organizations where company_id = (public.fn_signup_match(x->>'country_code', x->>'tax_id',
             x->>'company_name', x->>'company_name_local')).company)) order by n), '[]'::jsonb) from jsonb_array_elements(s.extra_orgs) with ordinality e(x, n)),
      'match', case when m.company_id is not null then jsonb_build_object('name', m.legal_name_en, 'account', core.portal_account(m.company_id)) end,
      'manager', (select u.full_name from users u where u.tenant_id = s.company_id and u.portal_role = 'logistics_manager' and u.is_active limit 1))
      order by s.submitted_at)
    from organization_signups s left join core.organizations m on m.company_id = s.match_company
    where s.status in ('HELD','ACTIVE') and s.user_id is not null), '[]'::jsonb);
end $function$;

-- 5. New functions start closed. Only the one the app's server calls is opened; the rest works inside the others.
grant execute on function public.fn_signup_countries(text) to service_role;

-- 6. New texts in 12 languages, and the note for the in-app documentation
insert into public.name_translations (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko, source, kind, reviewed)
select v.*, 'signupform23', 'dict', false from (values
  ('Dial prefix', 'مفتاح الاتصال الدولي', 'Ülke telefon kodu', 'Indicatif téléphonique', 'Prefijo telefónico', '国际区号', 'Ländervorwahl', 'देश का डायल कोड', 'Código do país', '国番号', 'Код страны', '국가 번호'),
  ('Mobile number, for example', 'رقم المحمول، مثال', 'Cep telefonu, örneğin', 'Numéro de mobile, par exemple', 'Número de móvil, por ejemplo', '手机号码示例', 'Mobilnummer, zum Beispiel', 'मोबाइल नंबर, उदाहरण', 'Número de telemóvel, por exemplo', '携帯電話番号の例', 'Номер мобильного, например', '휴대전화 번호 예'),
  ('Your function', 'وظيفتك', 'Göreviniz', 'Votre fonction', 'Su función', '您的职能', 'Ihre Funktion', 'आपकी भूमिका', 'A sua função', 'あなたの役割', 'Ваша должность', '담당 직무'),
  ('Logistics Director (multi organization)', 'مدير اللوجستيات العام (عدة مؤسسات)', 'Lojistik Direktörü (birden çok kuruluş)', 'Directeur logistique (plusieurs organisations)', 'Director de logística (varias organizaciones)', '物流总监（多个组织）', 'Logistikdirektor (mehrere Organisationen)', 'लॉजिस्टिक्स डायरेक्टर (कई संगठन)', 'Diretor de logística (várias organizações)', 'ロジスティクスディレクター（複数の組織）', 'Директор по логистике (несколько организаций)', '물류 이사(여러 조직)'),
  ('Logistics Manager (single organization)', 'مدير اللوجستيات (مؤسسة واحدة)', 'Lojistik Müdürü (tek kuruluş)', 'Responsable logistique (une seule organisation)', 'Gerente de logística (una organización)', '物流经理（单个组织）', 'Logistikmanager (eine Organisation)', 'लॉजिस्टिक्स मैनेजर (एक संगठन)', 'Gerente de logística (uma organização)', 'ロジスティクス管理者（1つの組織）', 'Менеджер по логистике (одна организация)', '물류 관리자(단일 조직)'),
  ('You register several organizations and manage them together', 'تسجل عدة مؤسسات وتديرها معًا', 'Birden çok kuruluş kaydeder ve birlikte yönetirsiniz', 'Vous enregistrez plusieurs organisations et les gérez ensemble', 'Registra varias organizaciones y las gestiona juntas', '您注册多个组织并统一管理', 'Sie registrieren mehrere Organisationen und verwalten sie gemeinsam', 'आप कई संगठन पंजीकृत करते हैं और उन्हें एक साथ संभालते हैं', 'Regista várias organizações e gere-as em conjunto', '複数の組織を登録し、まとめて管理します', 'Вы регистрируете несколько организаций и управляете ими вместе', '여러 조직을 등록하고 함께 관리합니다'),
  ('You register and manage one organization', 'تسجل مؤسسة واحدة وتديرها', 'Tek bir kuruluş kaydeder ve yönetirsiniz', 'Vous enregistrez et gérez une seule organisation', 'Registra y gestiona una organización', '您注册并管理一个组织', 'Sie registrieren und verwalten eine Organisation', 'आप एक संगठन पंजीकृत करते हैं और उसे संभालते हैं', 'Regista e gere uma organização', '1つの組織を登録して管理します', 'Вы регистрируете одну организацию и управляете ею', '하나의 조직을 등록하고 관리합니다'),
  ('This does not look like a tax ID of this country. Please check it', 'لا يبدو هذا رقمًا ضريبيًا لهذا البلد. يرجى مراجعته', 'Bu, bu ülkenin vergi numarasına benzemiyor. Lütfen kontrol edin', 'Cela ne ressemble pas à un identifiant fiscal de ce pays. Veuillez vérifier', 'No parece un NIF de este país. Compruébelo', '这不像该国家的税号，请检查', 'Das sieht nicht wie eine Steuernummer dieses Landes aus. Bitte prüfen', 'यह इस देश की कर पहचान संख्या जैसा नहीं लगता। कृपया जाँचें', 'Não parece um número fiscal deste país. Verifique', 'この国の納税者番号の形式と異なるようです。確認してください', 'Это не похоже на налоговый номер этой страны. Проверьте его', '이 국가의 세금 번호 형식과 다릅니다. 확인해 주세요'),
  ('Choose the dial prefix of your country', 'اختر مفتاح الاتصال الخاص ببلدك', 'Ülkenizin telefon kodunu seçin', 'Choisissez l’indicatif de votre pays', 'Elija el prefijo de su país', '请选择您所在国家的区号', 'Wählen Sie die Vorwahl Ihres Landes', 'अपने देश का डायल कोड चुनें', 'Escolha o código do seu país', '国番号を選んでください', 'Выберите код своей страны', '국가 번호를 선택하세요'),
  ('Enter your phone number', 'أدخل رقم هاتفك', 'Telefon numaranızı girin', 'Saisissez votre numéro de téléphone', 'Introduzca su número de teléfono', '请输入您的电话号码', 'Geben Sie Ihre Telefonnummer ein', 'अपना फ़ोन नंबर डालें', 'Introduza o seu número de telefone', '電話番号を入力してください', 'Введите номер телефона', '전화번호를 입력하세요'),
  ('This phone number does not fit the chosen country', 'رقم الهاتف لا يناسب البلد المختار', 'Bu telefon numarası seçilen ülkeye uymuyor', 'Ce numéro de téléphone ne correspond pas au pays choisi', 'Este número de teléfono no corresponde al país elegido', '此电话号码与所选国家不符', 'Diese Telefonnummer passt nicht zum gewählten Land', 'यह फ़ोन नंबर चुने गए देश से मेल नहीं खाता', 'Este número de telefone não corresponde ao país escolhido', 'この電話番号は選択した国の形式に合いません', 'Этот номер телефона не подходит к выбранной стране', '이 전화번호는 선택한 국가의 형식과 맞지 않습니다'),
  ('Choose your function', 'اختر وظيفتك', 'Görevinizi seçin', 'Choisissez votre fonction', 'Elija su función', '请选择您的职能', 'Wählen Sie Ihre Funktion', 'अपनी भूमिका चुनें', 'Escolha a sua função', '役割を選んでください', 'Выберите свою должность', '담당 직무를 선택하세요'),
  ('The same organization is listed twice', 'المؤسسة نفسها مذكورة مرتين', 'Aynı kuruluş iki kez listelenmiş', 'La même organisation figure deux fois', 'La misma organización aparece dos veces', '同一组织被列出两次', 'Dieselbe Organisation ist zweimal aufgeführt', 'एक ही संगठन दो बार दर्ज है', 'A mesma organização aparece duas vezes', '同じ組織が2回入力されています', 'Одна и та же организация указана дважды', '같은 조직이 두 번 입력되었습니다'),
  ('Add another organization', 'إضافة مؤسسة أخرى', 'Başka bir kuruluş ekle', 'Ajouter une autre organisation', 'Añadir otra organización', '添加另一个组织', 'Weitere Organisation hinzufügen', 'एक और संगठन जोड़ें', 'Adicionar outra organização', '別の組織を追加', 'Добавить ещё одну организацию', '다른 조직 추가'),
  ('Your first organization opens right away and you can look around. The others open when ByKonsol makes you Logistics Director.', 'تُفتح مؤسستك الأولى فورًا ويمكنك الاستكشاف. وتُفتح المؤسسات الأخرى عندما يعيّنك ByKonsol مديرًا عامًا للوجستيات.', 'İlk kuruluşunuz hemen açılır ve etrafa bakabilirsiniz. Diğerleri, ByKonsol sizi Lojistik Direktörü yaptığında açılır.', 'Votre première organisation s’ouvre tout de suite et vous pouvez explorer. Les autres s’ouvrent quand ByKonsol vous nomme Directeur logistique.', 'Su primera organización se abre de inmediato y puede explorar. Las demás se abren cuando ByKonsol le nombre Director de logística.', '您的第一个组织会立即开通，您可以先浏览。其他组织将在 ByKonsol 任命您为物流总监后开通。', 'Ihre erste Organisation wird sofort geöffnet und Sie können sich umsehen. Die anderen werden geöffnet, sobald ByKonsol Sie zum Logistikdirektor macht.', 'आपका पहला संगठन तुरंत खुल जाता है और आप देख सकते हैं। बाकी तब खुलते हैं जब ByKonsol आपको लॉजिस्टिक्स डायरेक्टर बनाता है।', 'A sua primeira organização abre de imediato e pode explorar. As outras abrem quando a ByKonsol o nomear Diretor de logística.', '最初の組織はすぐに開き、中を確認できます。その他の組織は、ByKonsol があなたをロジスティクスディレクターに任命すると開きます。', 'Ваша первая организация откроется сразу, и вы сможете осмотреться. Остальные откроются, когда ByKonsol назначит вас директором по логистике.', '첫 번째 조직은 바로 열리며 둘러볼 수 있습니다. 나머지는 ByKonsol이 물류 이사로 지정하면 열립니다.'),
  ('You can register up to 20 organizations at once', 'يمكنك تسجيل 20 مؤسسة كحد أقصى في المرة الواحدة', 'Bir seferde en fazla 20 kuruluş kaydedebilirsiniz', 'Vous pouvez enregistrer jusqu’à 20 organisations à la fois', 'Puede registrar hasta 20 organizaciones a la vez', '一次最多可注册 20 个组织', 'Sie können bis zu 20 Organisationen auf einmal registrieren', 'आप एक बार में अधिकतम 20 संगठन पंजीकृत कर सकते हैं', 'Pode registar até 20 organizações de uma vez', '一度に登録できる組織は20までです', 'За один раз можно зарегистрировать до 20 организаций', '한 번에 최대 20개 조직을 등록할 수 있습니다'),
  ('These organizations are already in ByKonsol, so they were not given to the new Logistics Director', 'هذه المؤسسات موجودة بالفعل في ByKonsol، لذلك لم تُسند إلى مدير اللوجستيات العام الجديد', 'Bu kuruluşlar zaten ByKonsol’da var, bu yüzden yeni Lojistik Direktörüne verilmedi', 'Ces organisations sont déjà dans ByKonsol et n’ont donc pas été attribuées au nouveau Directeur logistique', 'Estas organizaciones ya están en ByKonsol, por lo que no se asignaron al nuevo Director de logística', '这些组织已在 ByKonsol 中，因此未分配给新的物流总监', 'Diese Organisationen sind bereits in ByKonsol und wurden dem neuen Logistikdirektor daher nicht zugewiesen', 'ये संगठन ByKonsol में पहले से हैं, इसलिए नए लॉजिस्टिक्स डायरेक्टर को नहीं दिए गए', 'Estas organizações já estão no ByKonsol, por isso não foram atribuídas ao novo Diretor de logística', 'これらの組織は既に ByKonsol にあるため、新しいロジスティクスディレクターには割り当てられていません', 'Эти организации уже есть в ByKonsol, поэтому новому директору по логистике они не переданы', '이 조직들은 이미 ByKonsol에 있어 새 물류 이사에게 배정되지 않았습니다'),
  ('Does not look like a tax ID of this country', 'لا يبدو رقمًا ضريبيًا لهذا البلد', 'Bu ülkenin vergi numarasına benzemiyor', 'Ne ressemble pas à un identifiant fiscal de ce pays', 'No parece un NIF de este país', '不像该国家的税号', 'Sieht nicht wie eine Steuernummer dieses Landes aus', 'इस देश की कर पहचान संख्या जैसा नहीं लगता', 'Não parece um número fiscal deste país', 'この国の納税者番号の形式と異なるようです', 'Не похоже на налоговый номер этой страны', '이 국가의 세금 번호 형식과 다릅니다'),
  ('Function asked for', 'الوظيفة المطلوبة', 'İstenen görev', 'Fonction demandée', 'Función solicitada', '申请的职能', 'Gewünschte Funktion', 'माँगी गई भूमिका', 'Função pedida', '希望する役割', 'Запрошенная должность', '신청한 직무'),
  ('More organizations, created when you assign the Logistics Director', 'مؤسسات أخرى تُنشأ عند تعيين مدير اللوجستيات العام', 'Lojistik Direktörünü atadığınızda oluşturulacak diğer kuruluşlar', 'Autres organisations, créées quand vous nommez le Directeur logistique', 'Más organizaciones, que se crean al asignar el Director de logística', '其他组织，在您指定物流总监时创建', 'Weitere Organisationen, die beim Zuweisen des Logistikdirektors angelegt werden', 'अन्य संगठन, जो लॉजिस्टिक्स डायरेक्टर नियुक्त करने पर बनेंगे', 'Mais organizações, criadas quando atribuir o Diretor de logística', 'その他の組織（ロジスティクスディレクターを任命すると作成されます）', 'Другие организации, создаются при назначении директора по логистике', '기타 조직(물류 이사를 지정하면 생성됨)'),
  ('Already in ByKonsol, will not be linked', 'موجودة بالفعل في ByKonsol ولن تُربط', 'Zaten ByKonsol’da var, bağlanmayacak', 'Déjà dans ByKonsol, ne sera pas liée', 'Ya está en ByKonsol, no se vinculará', '已在 ByKonsol 中，不会关联', 'Bereits in ByKonsol, wird nicht verknüpft', 'ByKonsol में पहले से है, जोड़ा नहीं जाएगा', 'Já está no ByKonsol, não será associada', '既に ByKonsol にあるため、関連付けされません', 'Уже есть в ByKonsol, связана не будет', '이미 ByKonsol에 있어 연결되지 않습니다')) v(en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko)
on conflict (en) do nothing;

-- Column headings of the Countries list go to the translation queue
select public.fn_ui_queue(array['PHONE_FORMAT', 'PHONE_PATTERN', 'TAX_ID_PATTERN'])
 where exists (select 1 from public.mdx_tables where code = 'CNT');

select public.fn_app_change_note('Registration', 'The registration form asks for a phone number with the country''s dial prefix and checks it against the number format in Master Data > Countries (new columns PHONE_FORMAT and PHONE_PATTERN). The person chooses Logistics Director, with a form for up to 20 organizations, or Logistics Manager, with one organization. Countries come from Master Data, with the tax ID format of the chosen country as a guide. The Portal Super Admin sees the requested function and still assigns the role; the further organizations of a Logistics Director are created at that moment.')
 where exists (select 1 from public.mdx_tables where code = 'CNT');
