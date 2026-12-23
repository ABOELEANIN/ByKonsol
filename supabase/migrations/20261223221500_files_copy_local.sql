-- The nightly copy of the uploaded files goes to the owner's own computer (scripts/files-copy/files-copy.ps1). That computer
-- asks the function files-copy at Supabase with a key of its own; here is only the fingerprint of the key (SHA-256).
-- No row in audit.files_copy: the door is closed. After three days without a copy the portal admins get a message, once.
-- Undo: select cron.unschedule('files-copy-late'); drop the four functions and the table audit.files_copy;
-- delete from public.name_translations where source = 'files_copy'.
set local lock_timeout = '3s';

create table audit.files_copy (
  only_one boolean primary key default true check (only_one),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  made_at timestamptz not null default now(),
  asked_at timestamptz,
  done_at timestamptz,
  files integer,
  bytes bigint,
  warned_at timestamptz
);
comment on table audit.files_copy is 'The computer that keeps the second copy of the uploaded files: the fingerprint of its key, and its last copy';
alter table audit.files_copy enable row level security;

create function audit.fn_files_copy_known(p_key text) returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select exists (select 1 from audit.files_copy where key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex'));
$$;
comment on function audit.fn_files_copy_known(text) is 'Is this the key of the computer that keeps the copy of the uploaded files?';

create function public.fn_files_copy_list(p_key text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not audit.fn_files_copy_known(p_key) then return null; end if;
  update audit.files_copy set asked_at = now();
  return (select coalesce(jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'path', o.name, 'version', o.id || ' ' || o.updated_at,
      'size', (o.metadata ->> 'size')::bigint, 'type', o.metadata ->> 'mimetype',
      -- a file that was sent in parts has another kind of mark
      'md5', substring(o.metadata ->> 'eTag' from '^"?([0-9a-f]{32})"?$')) order by o.bucket_id, o.name), '[]')
    from storage.objects o where o.metadata is not null);
end $$;
comment on function public.fn_files_copy_list(text) is 'For the function files-copy (service role only): every uploaded file, or nothing for a wrong key';

create function public.fn_files_copy_done(p_key text, p_files integer, p_bytes bigint) returns boolean
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not audit.fn_files_copy_known(p_key) then return false; end if;
  update audit.files_copy set done_at = now(), files = p_files, bytes = p_bytes, warned_at = null;
  return true;
end $$;
comment on function public.fn_files_copy_done(text, integer, bigint) is 'For the function files-copy (service role only): the copy on the computer is complete and compared';

create function audit.fn_files_copy_late() returns boolean
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  update audit.files_copy set warned_at = now() where warned_at is null and coalesce(done_at, made_at) < now() - interval '3 days';
  if not found then return false; end if;
  insert into public.workflow_notifications (tenant_id, title, message, user_ids)
  select u.tenant_id, 'No copy of the uploaded files for 3 days',
    'Switch on the computer that keeps the copy and look at the file COPY FAILED.txt in its folder.', array_agg(u.id)
  from public.users u where u.is_active and u.removed_at is null and u.portal_role in ('super_admin', 'portal_admin') group by u.tenant_id;
  return true;
end $$;
comment on function audit.fn_files_copy_late() is 'Tells the portal admins once when there was no copy of the uploaded files for three days (every day)';

revoke all on function audit.fn_files_copy_known(text), audit.fn_files_copy_late(), public.fn_files_copy_list(text),
  public.fn_files_copy_done(text, integer, bigint) from public, anon, authenticated;
grant execute on function public.fn_files_copy_list(text), public.fn_files_copy_done(text, integer, bigint) to service_role;
select cron.schedule('files-copy-late', '20 8 * * *', 'select audit.fn_files_copy_late()');

-- The new texts, in all 12 app languages
insert into public.name_translations (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko, source, kind, reviewed) values
  ('No copy of the uploaded files for 3 days', 'لا توجد نسخة من الملفات المرفوعة منذ 3 أيام', '3 gündür yüklenen dosyaların kopyası yok', 'Aucune copie des fichiers téléversés depuis 3 jours', 'Sin copia de los archivos subidos desde hace 3 días', '已有 3 天没有上传文件的副本', 'Seit 3 Tagen keine Kopie der hochgeladenen Dateien', '3 दिनों से अपलोड की गई फ़ाइलों की कोई प्रति नहीं', 'Sem cópia dos ficheiros carregados há 3 dias', 'アップロードされたファイルのコピーが 3 日間ありません', 'Уже 3 дня нет копии загруженных файлов', '3일 동안 업로드된 파일의 사본이 없습니다', 'files_copy', 'dict', false),
  ('Switch on the computer that keeps the copy and look at the file COPY FAILED.txt in its folder.', 'شغّل الحاسوب الذي يحفظ النسخة وانظر إلى الملف COPY FAILED.txt في مجلده.', 'Kopyayı tutan bilgisayarı açın ve klasöründeki COPY FAILED.txt dosyasına bakın.', 'Allumez l’ordinateur qui garde la copie et regardez le fichier COPY FAILED.txt dans son dossier.', 'Encienda el ordenador que guarda la copia y mire el archivo COPY FAILED.txt en su carpeta.', '请打开保存副本的电脑，查看其文件夹中的 COPY FAILED.txt 文件。', 'Schalten Sie den Computer mit der Kopie ein und sehen Sie die Datei COPY FAILED.txt in seinem Ordner an.', 'प्रति रखने वाला कंप्यूटर चालू करें और उसके फ़ोल्डर में COPY FAILED.txt फ़ाइल देखें।', 'Ligue o computador que guarda a cópia e veja o ficheiro COPY FAILED.txt na pasta.', 'コピーを保存しているコンピューターの電源を入れ、フォルダー内の COPY FAILED.txt を確認してください。', 'Включите компьютер, на котором хранится копия, и откройте файл COPY FAILED.txt в его папке.', '사본을 보관하는 컴퓨터를 켜고 폴더의 COPY FAILED.txt 파일을 확인하세요.', 'files_copy', 'dict', false)
on conflict do nothing;
