-- Review findings 21 Dec 2026, step 1. Migration name: review21_01_function_list_leak
-- 1. public.functions: any signed-in user could read the job functions of every company ("functions read" was
--    USING true). Same readers as public.departments now: own company, its partners, a director's companies.
--    Portal admins keep their own policy ("platform admin all").
drop policy if exists "functions read" on public.functions;
drop policy if exists "functions: read" on public.functions;
create policy "functions: read" on public.functions for select to authenticated using (
  company_id = (select public.current_tenant_id())
  or company_id in (select public.fn_partner_company_ids())
  or company_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[]))
);

-- 2. item.custody_balance has no company filter and bypasses row level security. Only SECURITY DEFINER functions
--    that check the caller read it (public.fn_custody_balance, fn_custody_alerts, fn_cmp_*), so signed-in users
--    need no direct access.
revoke select on item.custody_balance from authenticated;

-- 3. The two new messages of the spreadsheet converter in the 12 languages.
insert into public.name_translations (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko, kind) values
  ('This file is too large to convert. Split it into smaller files and try again.', 'هذا الملف أكبر من أن يُحوَّل. قسّمه إلى ملفات أصغر وحاول مرة أخرى.', 'Bu dosya dönüştürmek için çok büyük. Daha küçük dosyalara bölüp tekrar deneyin.', 'Ce fichier est trop volumineux pour être converti. Divisez-le en fichiers plus petits et réessayez.', 'Este archivo es demasiado grande para convertirlo. Divídalo en archivos más pequeños e inténtelo de nuevo.', '此文件太大，无法转换。请将其拆分为较小的文件后重试。', 'Diese Datei ist zu groß zum Umwandeln. Teilen Sie sie in kleinere Dateien auf und versuchen Sie es erneut.', 'यह फ़ाइल बदलने के लिए बहुत बड़ी है। इसे छोटी फ़ाइलों में बाँटें और फिर से कोशिश करें।', 'Este arquivo é grande demais para converter. Divida-o em arquivos menores e tente novamente.', 'このファイルは大きすぎて変換できません。小さなファイルに分割して、もう一度お試しください。', 'Этот файл слишком большой для преобразования. Разделите его на файлы меньшего размера и повторите попытку.', '이 파일은 너무 커서 변환할 수 없습니다. 더 작은 파일로 나눈 후 다시 시도하세요.', 'dict'),
  ('This spreadsheet has too many rows or columns. Delete the empty ones or split the file, then try again.', 'يحتوي جدول البيانات هذا على عدد كبير جدًا من الصفوف أو الأعمدة. احذف الفارغ منها أو قسّم الملف، ثم حاول مرة أخرى.', 'Bu elektronik tabloda çok fazla satır veya sütun var. Boş olanları silin veya dosyayı bölün, ardından tekrar deneyin.', 'Cette feuille de calcul contient trop de lignes ou de colonnes. Supprimez celles qui sont vides ou divisez le fichier, puis réessayez.', 'Esta hoja de cálculo tiene demasiadas filas o columnas. Elimine las vacías o divida el archivo e inténtelo de nuevo.', '此电子表格的行或列过多。请删除空行空列或拆分文件，然后重试。', 'Diese Tabelle hat zu viele Zeilen oder Spalten. Löschen Sie die leeren oder teilen Sie die Datei auf und versuchen Sie es dann erneut.', 'इस स्प्रेडशीट में बहुत अधिक पंक्तियाँ या कॉलम हैं। खाली वाले हटाएँ या फ़ाइल को बाँटें, फिर दोबारा कोशिश करें।', 'Esta planilha tem linhas ou colunas demais. Exclua as vazias ou divida o arquivo e tente novamente.', 'このスプレッドシートは行または列が多すぎます。空の行や列を削除するかファイルを分割して、もう一度お試しください。', 'В этой таблице слишком много строк или столбцов. Удалите пустые или разделите файл, затем повторите попытку.', '이 스프레드시트에 행이나 열이 너무 많습니다. 빈 행과 열을 삭제하거나 파일을 나눈 후 다시 시도하세요.', 'dict')
on conflict do nothing;

select public.fn_app_change_note('Security', 'Job function names of a company (public.functions) can now be read only by that company, its partners, its Logistics Director and portal admins.');
select public.fn_app_change_note('Orders', 'The spreadsheet import refuses files that are too large (over 100 MB unpacked, 200,000 rows or 500 columns) with a clear message.');
