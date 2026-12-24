-- MY PROFILE: the Super Admin changes the own sign-in e-mail and department (texts of the page and the change note).
insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko)
select v.* from (values
  ('CHANGE E-MAIL', 'dict', 'profile24',
   'E-MAIL ÄNDERN',
   'ई-मेल बदलें',
   'ALTERAR E-MAIL',
   'メールアドレスを変更',
   'ИЗМЕНИТЬ E-MAIL',
   '이메일 변경'),
  ('You will sign in with the new address. We send a code to it first.', 'dict', 'profile24',
   'Sie melden sich künftig mit der neuen Adresse an. Zuerst senden wir einen Code dorthin.',
   'आप नए पते से साइन इन करेंगे। पहले हम उस पर एक कोड भेजते हैं।',
   'Vai iniciar sessão com o novo endereço. Primeiro enviamos um código para ele.',
   '今後は新しいアドレスでサインインします。まずそのアドレスにコードを送信します。',
   'Вы будете входить с новым адресом. Сначала мы отправим на него код.',
   '앞으로 새 주소로 로그인합니다. 먼저 그 주소로 코드를 보냅니다.'),
  ('Your sign-in e-mail is changed. Use the new address next time', 'dict', 'profile24',
   'Ihre Anmelde-E-Mail ist geändert. Verwenden Sie beim nächsten Mal die neue Adresse',
   'आपका साइन-इन ई-मेल बदल गया है। अगली बार नए पते का उपयोग करें',
   'O seu e-mail de início de sessão foi alterado. Use o novo endereço da próxima vez',
   'サインイン用メールアドレスを変更しました。次回から新しいアドレスを使ってください',
   'E-mail для входа изменён. В следующий раз используйте новый адрес',
   '로그인 이메일이 변경되었습니다. 다음부터 새 주소를 사용하세요'),
  ('You sign in with your e-mail. Your role and organization stay fixed, so the portal always keeps its Super Admin.', 'dict', 'profile24',
   'Sie melden sich mit Ihrer E-Mail an. Ihre Rolle und Organisation bleiben fest, damit das Portal immer seinen Super Admin behält.',
   'आप अपने ई-मेल से साइन इन करते हैं। आपकी भूमिका और संगठन स्थिर रहते हैं, ताकि पोर्टल में हमेशा सुपर एडमिन रहे।',
   'Inicia sessão com o seu e-mail. A sua função e organização ficam fixas, para que o portal mantenha sempre o seu Super Admin.',
   'メールアドレスでサインインします。ポータルに常にスーパー管理者がいるよう、役割と組織は固定されています。',
   'Вы входите с помощью e-mail. Ваша роль и организация не меняются, чтобы у портала всегда был Супер-администратор.',
   '이메일로 로그인합니다. 포털에 항상 슈퍼 관리자가 있도록 역할과 조직은 고정됩니다.'),
  ('Only the Super Admin can change the own sign-in e-mail', 'dict', 'profile24',
   'Nur der Super Admin kann die eigene Anmelde-E-Mail ändern',
   'केवल सुपर एडमिन अपना साइन-इन ई-मेल बदल सकता है',
   'Só o Super Admin pode alterar o próprio e-mail de início de sessão',
   '自分のサインイン用メールアドレスを変更できるのはスーパー管理者だけです',
   'Только Супер-администратор может изменить свой e-mail для входа',
   '슈퍼 관리자만 자신의 로그인 이메일을 변경할 수 있습니다')
) v (en, kind, source, de, hi, pt, ja, ru, ko)
on conflict do nothing;

select public.fn_app_change_note('My profile', 'On the page /profile the Super Admin now also changes the own sign-in e-mail and department, because nobody stands above that person. A new e-mail counts only after the current password and a 6-digit code that is mailed to the new address. Role and organization of the Super Admin stay fixed. For everybody else nothing changes: username, e-mail, role and organization are managed by an admin.');
