-- Goods that are not there cannot leave: an issue, a transfer, a scrap or a correction may not bring the stock of a good in one
-- site, bin and lot (a line of goods_services.stock_balance) below zero. Two people at the same moment wait for each other.
-- Undo: run the function goods_services.guard_stock_move() again without the block "goods that are not there", and
-- delete from public.name_translations where source = 'stock_zero'. No stored row changes.
set local lock_timeout = '3s';

create or replace function goods_services.guard_stock_move() returns trigger
language plpgsql security definer set search_path to 'goods_services', 'public', 'pg_temp' as $function$
declare v goods_services.goods_services%rowtype; v_there numeric;
begin
  if tg_op <> 'INSERT' then
    raise exception 'stock moves are never changed or deleted; post a correcting move instead' using errcode = '42501';
  end if;
  select * into v from goods_services.goods_services where organization_uid = new.organization_uid and item_code = new.item_code;
  if v.is_service then
    raise exception 'goods/service %: services have no stock', new.item_code using errcode = '23514';
  end if;
  if v.is_template then
    raise exception 'goods/service %: a template has no stock; move one of its variants', new.item_code using errcode = '23514';
  end if;
  if v.lot_tracked and new.lot_no is null then
    raise exception 'goods/service %: lot number is required (lot-tracked goods/service)', new.item_code using errcode = '23502';
  end if;
  if v.serial_tracked and new.serial_no is null then
    raise exception 'goods/service %: serial number is required (serial-tracked goods/service)', new.item_code using errcode = '23502';
  end if;
  -- goods that are not there
  if new.qty < 0 then
    perform pg_advisory_xact_lock(hashtextextended(concat_ws('|', 'stock', new.organization_uid, new.item_code, new.site_code), 0));
    select coalesce(sum(qty), 0) into v_there from goods_services.stock_move
     where organization_uid = new.organization_uid and item_code = new.item_code and site_code = new.site_code
       and bin_code is not distinct from new.bin_code and lot_no is not distinct from new.lot_no;
    if v_there + new.qty < 0 then
      raise exception 'Not enough stock of % at site %: % in this bin and lot, % needed. Check the quantity, bin and lot.',
        new.item_code, new.site_code, trim_scale(v_there), trim_scale(-new.qty) using errcode = '23514';
    end if;
  end if;
  new.created_by := coalesce((select username from public.users where id = auth.uid()), auth.uid()::text, current_user);
  new.created_at := now();
  return new;
end $function$;

-- The new text, in all 12 app languages
insert into public.name_translations (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko, source, kind, reviewed) values
  ('Not enough stock of {a} at site {b}: {c} in this bin and lot, {d} needed. Check the quantity, bin and lot.',
   'لا يوجد مخزون كافٍ من {a} في الموقع {b}: المتوفر {c} في هذا الرف وهذه الدفعة، والمطلوب {d}. تحقق من الكمية والرف والدفعة.',
   '{b} yerinde yeterli {a} stoğu yok: bu rafta ve partide {c} var, {d} gerekiyor. Miktarı, rafı ve partiyi kontrol edin.',
   'Stock insuffisant de {a} sur le site {b} : {c} dans cet emplacement et ce lot, {d} nécessaires. Vérifiez la quantité, l’emplacement et le lot.',
   'No hay existencias suficientes de {a} en el sitio {b}: {c} en esta ubicación y este lote, se necesitan {d}. Compruebe la cantidad, la ubicación y el lote.',
   '站点 {b} 的 {a} 库存不足：此货位和批次有 {c}，需要 {d}。请检查数量、货位和批次。',
   'Nicht genug Bestand von {a} am Standort {b}: {c} auf diesem Lagerplatz und in dieser Charge, {d} benötigt. Prüfen Sie Menge, Lagerplatz und Charge.',
   'साइट {b} पर {a} का पर्याप्त स्टॉक नहीं है: इस बिन और लॉट में {c} है, {d} चाहिए। मात्रा, बिन और लॉट जाँचें।',
   'Stock insuficiente de {a} no local {b}: {c} nesta posição e neste lote, são necessários {d}. Verifique a quantidade, a posição e o lote.',
   '拠点 {b} の {a} の在庫が不足しています：この棚とロットには {c}、必要数は {d} です。数量、棚、ロットを確認してください。',
   'Недостаточно запаса {a} на площадке {b}: в этой ячейке и партии {c}, нужно {d}. Проверьте количество, ячейку и партию.',
   '사이트 {b}의 {a} 재고가 부족합니다: 이 위치와 로트에 {c}, 필요 수량 {d}. 수량, 위치, 로트를 확인하세요.', 'stock_zero', 'dict', false)
on conflict do nothing;
