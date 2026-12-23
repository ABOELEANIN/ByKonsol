-- ICON LIBRARY: pictures the Portal Super Admin uploads for the icons of the app.
set local lock_timeout = '3s';

create table if not exists public.app_icons (
  name text primary key check (name ~ '^[a-z0-9-]{2,60}$'),
  dark text not null check (length(dark) <= 400000 and dark ~ '^data:image/(webp|png);base64,[A-Za-z0-9+/=]+$'),
  light text check (length(light) <= 400000 and light ~ '^data:image/(webp|png);base64,[A-Za-z0-9+/=]+$'),
  note text check (length(note) <= 300),
  updated_at timestamptz not null default now()
);
comment on table public.app_icons is 'Icon pictures uploaded by the Portal Super Admin (PLATFORM > ICON LIBRARY). They replace the built-in picture of the same name.';
comment on column public.app_icons.light is 'Picture for the light screen. Empty = the dark one is used on both.';
comment on column public.app_icons.updated_at is 'Part of the address of the picture, so that a new upload is loaded again.';

alter table public.app_icons enable row level security;
revoke all on public.app_icons from public, anon, authenticated;
grant select (name, dark, light, updated_at) on public.app_icons to anon;
grant select, insert, update, delete on public.app_icons to authenticated;
create policy app_icons_read on public.app_icons for select to anon, authenticated using (true);
create policy app_icons_add on public.app_icons for insert to authenticated with check ((select public.is_super_admin()));
create policy app_icons_change on public.app_icons for update to authenticated
  using ((select public.is_super_admin())) with check ((select public.is_super_admin()));
create policy app_icons_remove on public.app_icons for delete to authenticated using ((select public.is_super_admin()));
select audit.fn_attach('public.app_icons', '{updated_at}');

-- Texts of the screen in German, Hindi, Portuguese, Japanese, Russian and Korean (the other five are in the app).
insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko)
select v.* from (values
  ('ICON LIBRARY', 'dict', 'icons', 'SYMBOLBIBLIOTHEK', 'आइकन लाइब्रेरी', 'BIBLIOTECA DE ÍCONES', 'アイコンライブラリ', 'БИБЛИОТЕКА ЗНАЧКОВ', '아이콘 라이브러리'),
  ('ICONS IN USE AND ICONS STILL NEEDED', 'dict', 'icons', 'VERWENDETE UND NOCH BENÖTIGTE SYMBOLE', 'उपयोग में आइकन और अभी भी आवश्यक आइकन', 'ÍCONES EM USO E ÍCONES AINDA NECESSÁRIOS', '使用中のアイコンとまだ必要なアイコン', 'ИСПОЛЬЗУЕМЫЕ И ЕЩЁ НУЖНЫЕ ЗНАЧКИ', '사용 중인 아이콘과 아직 필요한 아이콘'),
  ('Search icons and places…', 'dict', 'icons', 'Symbole und Orte suchen…', 'आइकन और स्थान खोजें…', 'Pesquisar ícones e lugares…', 'アイコンと場所を検索…', 'Поиск значков и мест…', '아이콘 및 위치 검색…'),
  ('ICONS NEEDED', 'dict', 'icons', 'BENÖTIGTE SYMBOLE', 'आवश्यक आइकन', 'ÍCONES NECESSÁRIOS', '必要なアイコン', 'НУЖНЫЕ ЗНАЧКИ', '필요한 아이콘'),
  ('These places have no picture of their own yet. New pages are added here as the app grows. Until you upload a picture, the nearest icon or a simple sign is shown.', 'dict', 'icons', 'Diese Stellen haben noch kein eigenes Bild. Neue Seiten kommen hier hinzu, wenn die App wächst. Bis Sie ein Bild hochladen, wird das ähnlichste Symbol oder ein einfaches Zeichen gezeigt.', 'इन स्थानों की अभी अपनी कोई तस्वीर नहीं है। ऐप के बढ़ने के साथ नए पेज यहाँ जुड़ते हैं। जब तक आप तस्वीर अपलोड नहीं करते, सबसे मिलता-जुलता आइकन या एक साधारण चिह्न दिखता है।', 'Estes lugares ainda não têm imagem própria. As novas páginas são adicionadas aqui à medida que o aplicativo cresce. Até você enviar uma imagem, aparece o ícone mais próximo ou um sinal simples.', 'これらの場所にはまだ専用の画像がありません。アプリの成長に合わせて新しいページがここに追加されます。画像をアップロードするまでは、最も近いアイコンまたは簡単な記号が表示されます。', 'У этих мест ещё нет собственной картинки. Новые страницы добавляются сюда по мере развития приложения. Пока вы не загрузите картинку, показывается ближайший значок или простой знак.', '이 위치에는 아직 전용 그림이 없습니다. 앱이 커지면서 새 페이지가 여기에 추가됩니다. 그림을 업로드할 때까지 가장 비슷한 아이콘이나 간단한 기호가 표시됩니다.'),
  ('ICONS IN USE', 'dict', 'icons', 'VERWENDETE SYMBOLE', 'उपयोग में आइकन', 'ÍCONES EM USO', '使用中のアイコン', 'ИСПОЛЬЗУЕМЫЕ ЗНАЧКИ', '사용 중인 아이콘'),
  ('Every icon on the dark and on the light screen, and where it is shown.', 'dict', 'icons', 'Jedes Symbol auf dem dunklen und auf dem hellen Bildschirm und wo es gezeigt wird.', 'गहरी और हल्की स्क्रीन पर हर आइकन, और वह कहाँ दिखता है।', 'Cada ícone na tela escura e na clara, e onde ele aparece.', 'ダーク画面とライト画面のすべてのアイコンと、その表示場所。', 'Каждый значок на тёмном и на светлом экране и место, где он показан.', '어두운 화면과 밝은 화면의 모든 아이콘과 표시 위치.'),
  ('REPLACE', 'dict', 'icons', 'ERSETZEN', 'बदलें', 'SUBSTITUIR', '置き換え', 'ЗАМЕНИТЬ', '바꾸기'),
  ('REMOVE MY PICTURE', 'dict', 'icons', 'MEIN BILD ENTFERNEN', 'मेरी तस्वीर हटाएँ', 'REMOVER MINHA IMAGEM', '自分の画像を削除', 'УБРАТЬ МОЮ КАРТИНКУ', '내 그림 제거'),
  ('YOUR PICTURE', 'dict', 'icons', 'IHR BILD', 'आपकी तस्वीर', 'SUA IMAGEM', 'あなたの画像', 'ВАША КАРТИНКА', '내 그림'),
  ('UPLOAD ICON', 'dict', 'icons', 'SYMBOL HOCHLADEN', 'आइकन अपलोड करें', 'ENVIAR ÍCONE', 'アイコンをアップロード', 'ЗАГРУЗИТЬ ЗНАЧОК', '아이콘 업로드'),
  ('Use a square picture with a clear background, 192 pixels or larger (PNG, WebP or SVG). Without a light picture, the dark one shows on both.', 'dict', 'icons', 'Verwenden Sie ein quadratisches Bild mit durchsichtigem Hintergrund, 192 Pixel oder größer (PNG, WebP oder SVG). Ohne helles Bild wird das dunkle auf beiden gezeigt.', 'पारदर्शी पृष्ठभूमि वाली वर्गाकार तस्वीर उपयोग करें, 192 पिक्सेल या बड़ी (PNG, WebP या SVG)। हल्की तस्वीर न हो तो गहरी तस्वीर दोनों पर दिखती है।', 'Use uma imagem quadrada com fundo transparente, de 192 pixels ou mais (PNG, WebP ou SVG). Sem imagem clara, a escura aparece nas duas.', '背景が透明な正方形の画像（192 ピクセル以上、PNG、WebP、SVG）を使用してください。ライト用の画像がない場合は、ダーク用が両方に表示されます。', 'Используйте квадратную картинку с прозрачным фоном, 192 пикселя или больше (PNG, WebP или SVG). Без светлой картинки тёмная показывается на обоих экранах.', '배경이 투명한 정사각형 그림을 사용하세요. 192픽셀 이상(PNG, WebP 또는 SVG). 밝은 그림이 없으면 어두운 그림이 양쪽에 표시됩니다.'),
  ('Picture for the dark screen', 'dict', 'icons', 'Bild für den dunklen Bildschirm', 'गहरी स्क्रीन के लिए तस्वीर', 'Imagem para a tela escura', 'ダーク画面用の画像', 'Картинка для тёмного экрана', '어두운 화면용 그림'),
  ('Picture for the light screen', 'dict', 'icons', 'Bild für den hellen Bildschirm', 'हल्की स्क्रीन के लिए तस्वीर', 'Imagem para a tela clara', 'ライト画面用の画像', 'Картинка для светлого экрана', '밝은 화면용 그림'),
  ('Icon saved. Everybody sees it at the next page they open.', 'dict', 'icons', 'Symbol gespeichert. Alle sehen es auf der nächsten Seite, die sie öffnen.', 'आइकन सहेजा गया। सभी को अगला पेज खोलने पर दिखेगा।', 'Ícone salvo. Todos o veem na próxima página que abrirem.', 'アイコンを保存しました。次に開くページから全員に表示されます。', 'Значок сохранён. Все увидят его на следующей открытой странице.', '아이콘이 저장되었습니다. 다음에 여는 페이지부터 모두에게 보입니다.'),
  ('The first picture is back.', 'dict', 'icons', 'Das erste Bild ist zurück.', 'पहली तस्वीर वापस आ गई है।', 'A primeira imagem voltou.', '最初の画像に戻りました。', 'Первая картинка возвращена.', '처음 그림으로 돌아왔습니다.'),
  ('This file is not a picture. Use PNG, WebP or SVG.', 'dict', 'icons', 'Diese Datei ist kein Bild. Verwenden Sie PNG, WebP oder SVG.', 'यह फ़ाइल तस्वीर नहीं है। PNG, WebP या SVG उपयोग करें।', 'Este arquivo não é uma imagem. Use PNG, WebP ou SVG.', 'このファイルは画像ではありません。PNG、WebP、SVG を使用してください。', 'Этот файл не является картинкой. Используйте PNG, WebP или SVG.', '이 파일은 그림이 아닙니다. PNG, WebP 또는 SVG를 사용하세요.'),
  ('The icon library is only for the Portal Super Admin.', 'dict', 'icons', 'Die Symbolbibliothek ist nur für den Portal-Superadmin.', 'आइकन लाइब्रेरी केवल पोर्टल सुपर एडमिन के लिए है।', 'A biblioteca de ícones é apenas para o superadministrador do portal.', 'アイコンライブラリはポータルのスーパー管理者専用です。', 'Библиотека значков доступна только суперадминистратору портала.', '아이콘 라이브러리는 포털 최고 관리자만 사용할 수 있습니다.'),
  ('Side menu', 'dict', 'icons', 'Seitenmenü', 'साइड मेनू', 'Menu lateral', 'サイドメニュー', 'Боковое меню', '사이드 메뉴'),
  ('Buttons', 'dict', 'icons', 'Schaltflächen', 'बटन', 'Botões', 'ボタン', 'Кнопки', '버튼'),
  ('Workflow editor', 'dict', 'icons', 'Workflow-Editor', 'वर्कफ़्लो संपादक', 'Editor de fluxo de trabalho', 'ワークフローエディター', 'Редактор рабочих процессов', '워크플로 편집기')
) v(en, kind, source, de, hi, pt, ja, ru, ko)
where not exists (select 1 from public.name_translations n where lower(n.en) = lower(v.en));
