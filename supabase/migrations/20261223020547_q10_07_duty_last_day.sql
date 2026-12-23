-- The last day of a duty rate counts, as in goods_services.duty_pct, in the check against overlapping periods and on the screens.
-- Until now an import declaration on that day was estimated without duty.
CREATE OR REPLACE FUNCTION cst.fn_duty_pct(p_company_uid text, p_country text, p_hs text, p_on date DEFAULT CURRENT_DATE)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(
    (select o.duty_pct from goods_services.organization_duty_override o where o.company_uid = p_company_uid and o.hs_code = p_hs
       and p_on >= coalesce(o.effective_from, '-infinity') and p_on <= coalesce(o.effective_to, 'infinity')
       order by o.effective_from desc nulls last limit 1),
    (select r.duty_pct from goods_services.duty_rate r where r.country_code = p_country and r.hs_code = p_hs
       and p_on >= coalesce(r.effective_from, '-infinity') and p_on <= coalesce(r.effective_to, 'infinity')
       order by r.effective_from desc nulls last limit 1));
$function$;
