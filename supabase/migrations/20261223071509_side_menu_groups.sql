-- Names of the new side menu groups (owner, 23 Dec 2026). The groups themselves are in the app (sidebarNav.tsx).
-- They show while public.nav_menu_nodes is empty. A layout saved on /platform/menu goes first; the Portal Super Admin
-- clears it there with BACK TO BUILT-IN MENU.
insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko)
select v.* from (values
  ('MAIL BOX', 'dict', 'sidemenu', 'POSTFACH', 'मेल बॉक्स', 'CAIXA DE E-MAIL', 'メールボックス', 'ПОЧТОВЫЙ ЯЩИК', '메일함'),
  ('PROCESS SETUP', 'dict', 'sidemenu', 'PROZESSEINRICHTUNG', 'प्रक्रिया सेटअप', 'CONFIGURAÇÃO DE PROCESSOS', 'プロセス設定', 'НАСТРОЙКА ПРОЦЕССОВ', '프로세스 설정'),
  ('ORGANIZATIONS & USERS', 'dict', 'sidemenu', 'ORGANISATIONEN & BENUTZER', 'संगठन और उपयोगकर्ता', 'ORGANIZAÇÕES E USUÁRIOS', '組織とユーザー', 'ОРГАНИЗАЦИИ И ПОЛЬЗОВАТЕЛИ', '조직 및 사용자'),
  ('ARTIFICIAL INTELLIGENCE', 'dict', 'sidemenu', 'KÜNSTLICHE INTELLIGENZ', 'कृत्रिम बुद्धिमत्ता', 'INTELIGÊNCIA ARTIFICIAL', '人工知能', 'ИСКУССТВЕННЫЙ ИНТЕЛЛЕКТ', '인공지능'),
  ('ADMIN PANEL', 'dict', 'sidemenu', 'ADMINBEREICH', 'एडमिन पैनल', 'PAINEL DE ADMINISTRAÇÃO', '管理パネル', 'ПАНЕЛЬ АДМИНИСТРАТОРА', '관리자 패널')
) v(en, kind, source, de, hi, pt, ja, ru, ko)
on conflict do nothing;

select public.fn_app_change_note('Side menu', 'The side menu has clearer groups for every user. Orders are under OPERATIONS, email setup is in MAIL BOX, and PROCESS SETUP, ORGANIZATIONS & USERS and ARTIFICIAL INTELLIGENCE are groups of their own. The Portal Super Admin can still rearrange it on the MENU LAYOUT page.');
