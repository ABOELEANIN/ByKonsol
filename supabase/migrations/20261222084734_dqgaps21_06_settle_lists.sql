-- 22 Dec 2026: vendor countries, duplicate organizations and doubtful HS codes settled on the live database.
-- The rows are client data and are not kept here; the backup repository has the migration as it was applied.
set local lock_timeout = '5s';
create schema if not exists retired;

create table retired.dq22_org_country_20261222 (old_uid text primary key, new_uid text not null, why text not null, done boolean not null default false);
create table retired.dq22_org_merge_20261222 (drop_uid text primary key, keep_uid text not null, done boolean not null default false);
create table retired.dq22_copy_20261222 (id bigint generated always as identity primary key, tbl text not null, row_data jsonb not null);
create table retired.dq22_item_hs_20261222 (company_uid text, item_code text, old_hs_code text, new_hs_code text, why text, primary key (company_uid, item_code));


