-- A customs declaration can say ECONOMIC ZONE. Sites, lots, licences, custody periods and production in a zone already knew this regime,
-- only the declaration did not, so goods of an economic zone were declared as FREE ZONE. It is treated like a free zone: goods are in
-- custody and their duty is suspended, not paid. No rate and no rule of law is added here.
alter table cst.declaration drop constraint declaration_regime_check;
alter table cst.declaration add constraint declaration_regime_check
  check (regime in ('HOME_USE', 'EXPORT', 'TEMP_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'DRAWBACK', 'TRANSIT', 'RE_EXPORT', 'QIZ'));

create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if position(was in d) = 0 then raise exception '% is not as expected', f; end if;
  execute replace(d, was, becomes);
end $$;
do $$ begin
  -- duty of these goods is suspended
  perform pg_temp.splice('cst.fn_lot_duty(text, text, text)', '''FREE_ZONE'', ''TRANSIT''', '''FREE_ZONE'', ''ECONOMIC_ZONE'', ''TRANSIT''');
  perform pg_temp.splice('public.fn_rcv_lines(text)', '''FREE_ZONE'', ''TRANSIT''', '''FREE_ZONE'', ''ECONOMIC_ZONE'', ''TRANSIT''');
  perform pg_temp.splice('public.fn_rcv_payment_save(jsonb)', '''FREE_ZONE'', ''TRANSIT''', '''FREE_ZONE'', ''ECONOMIC_ZONE'', ''TRANSIT''');
  -- a support programme that leaves out zones leaves out this one too
  perform pg_temp.splice('cst.fn_programmes_hold(uuid)', 'd.regime = ''FREE_ZONE''', 'd.regime in (''FREE_ZONE'', ''ECONOMIC_ZONE'')');
  -- a lot takes the regime of its import declaration
  perform pg_temp.splice('goods_services.guard_lot()', 'when ''FREE_ZONE'' then ''FREE_ZONE''', 'when ''FREE_ZONE'' then ''FREE_ZONE'' when ''ECONOMIC_ZONE'' then ''ECONOMIC_ZONE''');
  perform pg_temp.splice('goods_services.guard_lot()', 'economic zone / bonded sites keep their own (cst has no code for them)', 'economic zone / bonded sites keep their own');
end $$;
