-- The undo copies of the data fills of 21 and 22 December are removed; the fills stay.
-- Applied live with a check of the DB lane in front, which a database built from the files does not need.
set local lock_timeout = '5s';

drop table retired.dq21_terms_20261221, retired.dq21_item_hs_20261221, retired.dq21_pay_default_20261222,
  retired.dq21_item_hs_name_20261222, retired.dq22_item_names_20261222, retired.dq22_currency_20261222,
  retired.dq22_copy_20261222, retired.dq21_hs_rules_20261222, retired.dq22_org_merge_20261222,
  retired.dq22_item_hs_20261222, retired.dq22_org_country_20261222;
