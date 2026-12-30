-- The daily copy of the uploaded files goes to Google Drive, no longer to the owner's computer (owner, 30 December 2026).
-- The backup job makes a key for each run and keeps only its fingerprint here. New: the text that the portal admins get after three days.
-- Undo: audit.fn_files_copy_late() as in 20261223221500_files_copy_local.sql.
set local lock_timeout = '3s';

comment on table audit.files_copy is 'The daily copy of the uploaded files in Google Drive: the fingerprint of the key of its run, and the last copy';

create or replace function audit.fn_files_copy_late() returns boolean
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  update audit.files_copy set warned_at = now() where warned_at is null and coalesce(done_at, made_at) < now() - interval '3 days';
  if not found then return false; end if;
  insert into public.workflow_notifications (tenant_id, title, message, user_ids)
  select u.tenant_id, 'No copy of the uploaded files for 3 days',
    'Look at the last run of "Database backup" in the backup repository.', array_agg(u.id)
  from public.users u where u.is_active and u.removed_at is null and u.portal_role in ('super_admin', 'portal_admin') group by u.tenant_id;
  return true;
end $$;

-- The new text, in all 12 app languages
insert into public.name_translations (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko, source, kind, reviewed) values
  ('Look at the last run of "Database backup" in the backup repository.', 'انظر إلى آخر تشغيل لمهمة "Database backup" في مستودع النسخ الاحتياطي.', 'Yedekleme deposundaki "Database backup" görevinin son çalışmasına bakın.', 'Regardez la dernière exécution de « Database backup » dans le dépôt des sauvegardes.', 'Mire la última ejecución de «Database backup» en el repositorio de copias de seguridad.', '请查看备份仓库中“Database backup”任务的最近一次运行。', 'Sehen Sie sich den letzten Lauf von „Database backup“ im Repository der Sicherungen an.', 'बैकअप रिपॉज़िटरी में "Database backup" का पिछला रन देखें।', 'Veja a última execução de «Database backup» no repositório das cópias de segurança.', 'バックアップ用リポジトリの「Database backup」の最新の実行を確認してください。', 'Посмотрите последний запуск «Database backup» в репозитории резервных копий.', '백업 저장소에서 "Database backup"의 최근 실행을 확인하세요.', 'files_copy', 'dict', false)
on conflict do nothing;
