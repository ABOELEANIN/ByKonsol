-- Data quality gaps, step 7 (owner 22 Dec 2026): correct wrong English item names from the Arabic names, and a default currency
-- by country for partners without one. Rules: docs/data/quality.md. The undo script is kept with the project files.
set local lock_timeout = '5s';
create schema if not exists retired;

-- 1. English item names. Only names that are still the known wrong ones are changed.
-- The corrected names are company data, so they are loaded into this table before this file runs and are not in the repo.
create table if not exists retired.dq22_item_names_20261222 (
  company_uid text not null, item_code text not null, old_description text not null, old_names jsonb, new_description text not null,
  primary key (company_uid, item_code));
comment on table retired.dq22_item_names_20261222 is 'Undo data: item names before the correction of 22 Dec 2026 (all languages)';

-- Without "en" the translation job makes the other languages again, from the corrected English and the Arabic name.
update item.item i
   set description = u.new_description, name_i18n = jsonb_build_object('ar', i.name_i18n ->> 'ar')
  from retired.dq22_item_names_20261222 u
 where i.company_uid = u.company_uid and i.item_code = u.item_code and i.description = u.old_description
   and coalesce(i.name_i18n ->> 'ar', '') <> '';

-- 2. Default currency by country, for partners without one: a default, not an agreed currency.
create table if not exists retired.dq22_currency_20261222 (id uuid primary key, old_details jsonb, currency text not null);
comment on table retired.dq22_currency_20261222 is 'Undo data: partner roles that got a default currency by country on 22 Dec 2026';

insert into retired.dq22_currency_20261222
select r.id, r.details,
       case when o.country_code = 'EG' then 'EGP'
            when o.country_code = 'SA' then 'SAR'
            when o.country_code = 'AE' then 'AED'
            when o.country_code = 'LY' then 'LYD'
            when o.country_code in ('AT', 'BE', 'BG', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT',
                                    'NL', 'PT', 'SI', 'SK', 'GP', 'MQ', 'RE') then 'EUR'
            else 'USD' end
  from core.organization_partner_roles r join core.organizations o on o.org_uid = r.partner_uid
 where r.currency is null and o.country_code is not null
on conflict do nothing;

update core.organization_partner_roles r
   set currency = u.currency,
       details = coalesce(r.details, '{}'::jsonb)
                 || jsonb_build_object('DEFAULT_CUR', u.currency, 'CUR_SOURCE', 'Default by country 22 Dec 2026')
  from retired.dq22_currency_20261222 u
 where r.id = u.id and r.currency is null;