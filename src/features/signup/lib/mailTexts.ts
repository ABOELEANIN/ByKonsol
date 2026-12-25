// Account e-mails in the 12 portal languages. Kept here, not in the screen dictionaries: e-mails are written on the server.
import { isLocale, RTL, type Locale } from '@/infra/i18n/messages'

export interface Mail {
  subject: string
  html: string
  text: string
}
export type MailKind = 'signup' | 'reset' | 'code' | 'lm' | 'ld' | 'open' | 'info' | 'rejected'
/** subject, message, button ('' = no button) */
type Line = [string, string, string]
type Texts = Record<MailKind, Line> & { hi: string; foot: string }

export const MAIL_TEXTS: Record<Locale, Texts> = {
  en: {
    hi: 'Hello',
    foot: 'If you did not ask for this, ignore this e-mail.',
    signup: [
      'Finish your MyLogistics registration',
      'Press the button to choose your password and register your organization. The link works once, for one hour.',
      'CHOOSE YOUR PASSWORD',
    ],
    reset: [
      'Reset your MyLogistics password',
      'Press the button to choose a new password. The link works once, for one hour.',
      'CHOOSE A NEW PASSWORD',
    ],
    code: [
      'Your MyLogistics code',
      'Enter this code in My Profile to confirm your recovery e-mail. It works for 15 minutes.',
      '',
    ],
    lm: [
      'You are now a Logistics Manager in MyLogistics',
      'You are now the Logistics Manager of {company}. Sign in and set up two-step sign-in to start working.',
      'OPEN MYLOGISTICS',
    ],
    ld: [
      'You are now a Logistics Director in MyLogistics',
      'You are now a Logistics Director for {company}. Sign in and set up two-step sign-in to start working.',
      'OPEN MYLOGISTICS',
    ],
    open: [
      'Your organization is ready in MyLogistics',
      '{company} is ready. You can sign in and explore while ByKonsol assigns your role.',
      'OPEN MYLOGISTICS',
    ],
    info: [
      'ByKonsol needs more information',
      'We need a little more information about {company} before we can continue: {reason}',
      'UPDATE YOUR REGISTRATION',
    ],
    rejected: ['Your MyLogistics registration', 'We could not accept the registration of {company}: {reason}', ''],
  },
  ar: {
    hi: 'مرحبًا',
    foot: 'إذا لم تطلب ذلك، فتجاهل هذه الرسالة.',
    signup: [
      'أكمل تسجيلك في MyLogistics',
      'اضغط على الزر لاختيار كلمة المرور وتسجيل مؤسستك. يعمل الرابط مرة واحدة ولمدة ساعة.',
      'اختر كلمة المرور',
    ],
    reset: [
      'إعادة تعيين كلمة مرور MyLogistics',
      'اضغط على الزر لاختيار كلمة مرور جديدة. يعمل الرابط مرة واحدة ولمدة ساعة.',
      'اختر كلمة مرور جديدة',
    ],
    code: [
      'رمز MyLogistics الخاص بك',
      'أدخل هذا الرمز في ملفي الشخصي لتأكيد بريد الاسترداد. يعمل الرمز لمدة 15 دقيقة.',
      '',
    ],
    lm: [
      'أصبحت مدير لوجستيات في MyLogistics',
      'أصبحت الآن مدير اللوجستيات في {company}. سجّل الدخول وفعّل التحقق بخطوتين لبدء العمل.',
      'افتح MyLogistics',
    ],
    ld: [
      'أصبحت مدير لوجستيات عامًا في MyLogistics',
      'أصبحت الآن المدير العام للوجستيات في {company}. سجّل الدخول وفعّل التحقق بخطوتين لبدء العمل.',
      'افتح MyLogistics',
    ],
    open: [
      'مؤسستك جاهزة في MyLogistics',
      'مؤسسة {company} جاهزة. يمكنك تسجيل الدخول والاستكشاف إلى أن يحدد ByKonsol دورك.',
      'افتح MyLogistics',
    ],
    info: [
      'يحتاج ByKonsol إلى مزيد من المعلومات',
      'نحتاج إلى معلومات إضافية عن {company} قبل المتابعة: {reason}',
      'حدّث تسجيلك',
    ],
    rejected: ['تسجيلك في MyLogistics', 'لم نتمكن من قبول تسجيل {company}: {reason}', ''],
  },
  tr: {
    hi: 'Merhaba',
    foot: 'Bunu siz istemediyseniz bu e-postayı dikkate almayın.',
    signup: [
      'MyLogistics kaydınızı tamamlayın',
      'Şifrenizi seçmek ve kuruluşunuzu kaydetmek için düğmeye basın. Bağlantı bir kez ve bir saat boyunca çalışır.',
      'ŞİFRENİZİ SEÇİN',
    ],
    reset: [
      'MyLogistics şifrenizi sıfırlayın',
      'Yeni bir şifre seçmek için düğmeye basın. Bağlantı bir kez ve bir saat boyunca çalışır.',
      'YENİ ŞİFRE SEÇİN',
    ],
    code: [
      'MyLogistics kodunuz',
      'Kurtarma e-postanızı onaylamak için bu kodu Profilim sayfasına girin. Kod 15 dakika geçerlidir.',
      '',
    ],
    lm: [
      'Artık MyLogistics Lojistik Yöneticisisiniz',
      'Artık {company} kuruluşunun Lojistik Yöneticisisiniz. Çalışmaya başlamak için giriş yapın ve iki adımlı girişi kurun.',
      'MYLOGISTICS’İ AÇ',
    ],
    ld: [
      'Artık MyLogistics Lojistik Direktörüsünüz',
      'Artık {company} için Lojistik Direktörüsünüz. Çalışmaya başlamak için giriş yapın ve iki adımlı girişi kurun.',
      'MYLOGISTICS’İ AÇ',
    ],
    open: [
      'Kuruluşunuz MyLogistics’te hazır',
      '{company} hazır. ByKonsol rolünüzü atarken giriş yapıp keşfedebilirsiniz.',
      'MYLOGISTICS’İ AÇ',
    ],
    info: [
      'ByKonsol daha fazla bilgi istiyor',
      'Devam etmeden önce {company} hakkında biraz daha bilgiye ihtiyacımız var: {reason}',
      'KAYDINIZI GÜNCELLEYİN',
    ],
    rejected: ['MyLogistics kaydınız', '{company} kaydını kabul edemedik: {reason}', ''],
  },
  fr: {
    hi: 'Bonjour',
    foot: 'Si vous n’avez rien demandé, ignorez cet e-mail.',
    signup: [
      'Terminez votre inscription à MyLogistics',
      'Appuyez sur le bouton pour choisir votre mot de passe et enregistrer votre organisation. Le lien fonctionne une seule fois, pendant une heure.',
      'CHOISIR VOTRE MOT DE PASSE',
    ],
    reset: [
      'Réinitialisez votre mot de passe MyLogistics',
      'Appuyez sur le bouton pour choisir un nouveau mot de passe. Le lien fonctionne une seule fois, pendant une heure.',
      'CHOISIR UN NOUVEAU MOT DE PASSE',
    ],
    code: [
      'Votre code MyLogistics',
      'Saisissez ce code dans Mon profil pour confirmer votre e-mail de récupération. Il est valable 15 minutes.',
      '',
    ],
    lm: [
      'Vous êtes maintenant Responsable logistique dans MyLogistics',
      'Vous êtes maintenant Responsable logistique de {company}. Connectez-vous et activez la connexion en deux étapes pour commencer.',
      'OUVRIR MYLOGISTICS',
    ],
    ld: [
      'Vous êtes maintenant Directeur logistique dans MyLogistics',
      'Vous êtes maintenant Directeur logistique pour {company}. Connectez-vous et activez la connexion en deux étapes pour commencer.',
      'OUVRIR MYLOGISTICS',
    ],
    open: [
      'Votre organisation est prête dans MyLogistics',
      '{company} est prête. Vous pouvez vous connecter et explorer pendant que ByKonsol attribue votre rôle.',
      'OUVRIR MYLOGISTICS',
    ],
    info: [
      'ByKonsol a besoin de plus d’informations',
      'Il nous faut quelques informations de plus sur {company} avant de continuer : {reason}',
      'METTRE À JOUR VOTRE INSCRIPTION',
    ],
    rejected: [
      'Votre inscription à MyLogistics',
      'Nous n’avons pas pu accepter l’inscription de {company} : {reason}',
      '',
    ],
  },
  es: {
    hi: 'Hola',
    foot: 'Si no lo ha solicitado, ignore este correo.',
    signup: [
      'Complete su registro en MyLogistics',
      'Pulse el botón para elegir su contraseña y registrar su organización. El enlace funciona una sola vez, durante una hora.',
      'ELEGIR SU CONTRASEÑA',
    ],
    reset: [
      'Restablezca su contraseña de MyLogistics',
      'Pulse el botón para elegir una contraseña nueva. El enlace funciona una sola vez, durante una hora.',
      'ELEGIR UNA CONTRASEÑA NUEVA',
    ],
    code: [
      'Su código de MyLogistics',
      'Introduzca este código en Mi perfil para confirmar su correo de recuperación. Vale durante 15 minutos.',
      '',
    ],
    lm: [
      'Ahora es Gerente de Logística en MyLogistics',
      'Ahora es el Gerente de Logística de {company}. Inicie sesión y active el acceso en dos pasos para empezar a trabajar.',
      'ABRIR MYLOGISTICS',
    ],
    ld: [
      'Ahora es Director de Logística en MyLogistics',
      'Ahora es Director de Logística de {company}. Inicie sesión y active el acceso en dos pasos para empezar a trabajar.',
      'ABRIR MYLOGISTICS',
    ],
    open: [
      'Su organización está lista en MyLogistics',
      '{company} está lista. Puede iniciar sesión y explorar mientras ByKonsol asigna su función.',
      'ABRIR MYLOGISTICS',
    ],
    info: [
      'ByKonsol necesita más información',
      'Necesitamos algo más de información sobre {company} antes de continuar: {reason}',
      'ACTUALIZAR SU REGISTRO',
    ],
    rejected: ['Su registro en MyLogistics', 'No hemos podido aceptar el registro de {company}: {reason}', ''],
  },
  'zh-CN': {
    hi: '您好',
    foot: '如果不是您本人操作，请忽略此邮件。',
    signup: [
      '完成您的 MyLogistics 注册',
      '点击按钮设置密码并注册您的组织。链接仅可使用一次，一小时内有效。',
      '设置密码',
    ],
    reset: ['重置您的 MyLogistics 密码', '点击按钮设置新密码。链接仅可使用一次，一小时内有效。', '设置新密码'],
    code: ['您的 MyLogistics 验证码', '请在“我的资料”中输入此验证码以确认您的恢复邮箱。15 分钟内有效。', ''],
    lm: [
      '您已成为 MyLogistics 物流经理',
      '您现在是 {company} 的物流经理。请登录并设置两步登录以开始工作。',
      '打开 MYLOGISTICS',
    ],
    ld: [
      '您已成为 MyLogistics 物流总监',
      '您现在是 {company} 的物流总监。请登录并设置两步登录以开始工作。',
      '打开 MYLOGISTICS',
    ],
    open: [
      '您的组织已在 MyLogistics 中就绪',
      '{company} 已就绪。在 ByKonsol 为您分配角色期间，您可以登录并浏览。',
      '打开 MYLOGISTICS',
    ],
    info: ['ByKonsol 需要更多信息', '在继续之前，我们需要更多关于 {company} 的信息：{reason}', '更新您的注册信息'],
    rejected: ['您的 ByKonsol 注册', '我们无法接受 {company} 的注册：{reason}', ''],
  },
  de: {
    hi: 'Hallo',
    foot: 'Wenn Sie das nicht angefordert haben, ignorieren Sie diese E-Mail.',
    signup: [
      'Schließen Sie Ihre MyLogistics-Registrierung ab',
      'Klicken Sie auf die Schaltfläche, um Ihr Passwort zu wählen und Ihre Organisation zu registrieren. Der Link funktioniert einmal, eine Stunde lang.',
      'PASSWORT WÄHLEN',
    ],
    reset: [
      'Setzen Sie Ihr MyLogistics-Passwort zurück',
      'Klicken Sie auf die Schaltfläche, um ein neues Passwort zu wählen. Der Link funktioniert einmal, eine Stunde lang.',
      'NEUES PASSWORT WÄHLEN',
    ],
    code: [
      'Ihr MyLogistics-Code',
      'Geben Sie diesen Code in Mein Profil ein, um Ihre Wiederherstellungs-E-Mail zu bestätigen. Er gilt 15 Minuten.',
      '',
    ],
    lm: [
      'Sie sind jetzt Logistikmanager in MyLogistics',
      'Sie sind jetzt Logistikmanager von {company}. Melden Sie sich an und richten Sie die Anmeldung in zwei Schritten ein, um zu beginnen.',
      'MYLOGISTICS ÖFFNEN',
    ],
    ld: [
      'Sie sind jetzt Logistikdirektor in MyLogistics',
      'Sie sind jetzt Logistikdirektor für {company}. Melden Sie sich an und richten Sie die Anmeldung in zwei Schritten ein, um zu beginnen.',
      'MYLOGISTICS ÖFFNEN',
    ],
    open: [
      'Ihre Organisation ist in MyLogistics bereit',
      '{company} ist bereit. Sie können sich anmelden und sich umsehen, während ByKonsol Ihre Rolle zuweist.',
      'MYLOGISTICS ÖFFNEN',
    ],
    info: [
      'ByKonsol benötigt weitere Angaben',
      'Wir benötigen noch einige Angaben zu {company}, bevor wir fortfahren können: {reason}',
      'REGISTRIERUNG AKTUALISIEREN',
    ],
    rejected: [
      'Ihre MyLogistics-Registrierung',
      'Wir konnten die Registrierung von {company} nicht annehmen: {reason}',
      '',
    ],
  },
  hi: {
    hi: 'नमस्ते',
    foot: 'यदि आपने इसका अनुरोध नहीं किया, तो इस ई-मेल को अनदेखा करें।',
    signup: [
      'अपना MyLogistics पंजीकरण पूरा करें',
      'अपना पासवर्ड चुनने और अपना संगठन पंजीकृत करने के लिए बटन दबाएँ। लिंक एक बार, एक घंटे तक काम करता है।',
      'अपना पासवर्ड चुनें',
    ],
    reset: [
      'अपना MyLogistics पासवर्ड रीसेट करें',
      'नया पासवर्ड चुनने के लिए बटन दबाएँ। लिंक एक बार, एक घंटे तक काम करता है।',
      'नया पासवर्ड चुनें',
    ],
    code: [
      'आपका MyLogistics कोड',
      'अपना रिकवरी ई-मेल पक्का करने के लिए यह कोड मेरी प्रोफ़ाइल में डालें। यह 15 मिनट तक काम करता है।',
      '',
    ],
    lm: [
      'अब आप MyLogistics में लॉजिस्टिक्स मैनेजर हैं',
      'अब आप {company} के लॉजिस्टिक्स मैनेजर हैं। काम शुरू करने के लिए साइन इन करें और दो-चरणीय साइन-इन सेट करें।',
      'MYLOGISTICS खोलें',
    ],
    ld: [
      'अब आप MyLogistics में लॉजिस्टिक्स डायरेक्टर हैं',
      'अब आप {company} के लॉजिस्टिक्स डायरेक्टर हैं। काम शुरू करने के लिए साइन इन करें और दो-चरणीय साइन-इन सेट करें।',
      'MYLOGISTICS खोलें',
    ],
    open: [
      'आपका संगठन MyLogistics में तैयार है',
      '{company} तैयार है। जब तक ByKonsol आपकी भूमिका तय करता है, आप साइन इन करके देख सकते हैं।',
      'MYLOGISTICS खोलें',
    ],
    info: [
      'ByKonsol को और जानकारी चाहिए',
      'आगे बढ़ने से पहले हमें {company} के बारे में थोड़ी और जानकारी चाहिए: {reason}',
      'अपना पंजीकरण अपडेट करें',
    ],
    rejected: ['आपका MyLogistics पंजीकरण', 'हम {company} का पंजीकरण स्वीकार नहीं कर सके: {reason}', ''],
  },
  pt: {
    hi: 'Olá',
    foot: 'Se você não pediu isto, ignore este e-mail.',
    signup: [
      'Conclua seu cadastro no MyLogistics',
      'Clique no botão para escolher sua senha e cadastrar sua organização. O link funciona uma única vez, por uma hora.',
      'ESCOLHER SUA SENHA',
    ],
    reset: [
      'Redefina sua senha do MyLogistics',
      'Clique no botão para escolher uma nova senha. O link funciona uma única vez, por uma hora.',
      'ESCOLHER UMA NOVA SENHA',
    ],
    code: [
      'Seu código MyLogistics',
      'Digite este código em Meu perfil para confirmar seu e-mail de recuperação. Ele vale por 15 minutos.',
      '',
    ],
    lm: [
      'Você agora é Gerente de Logística no MyLogistics',
      'Você agora é Gerente de Logística da {company}. Entre e configure o acesso em duas etapas para começar a trabalhar.',
      'ABRIR O MYLOGISTICS',
    ],
    ld: [
      'Você agora é Diretor de Logística no MyLogistics',
      'Você agora é Diretor de Logística da {company}. Entre e configure o acesso em duas etapas para começar a trabalhar.',
      'ABRIR O MYLOGISTICS',
    ],
    open: [
      'Sua organização está pronta no MyLogistics',
      '{company} está pronta. Você pode entrar e explorar enquanto o ByKonsol define sua função.',
      'ABRIR O MYLOGISTICS',
    ],
    info: [
      'O ByKonsol precisa de mais informações',
      'Precisamos de mais algumas informações sobre {company} antes de continuar: {reason}',
      'ATUALIZAR SEU CADASTRO',
    ],
    rejected: ['Seu cadastro no MyLogistics', 'Não foi possível aceitar o cadastro de {company}: {reason}', ''],
  },
  ja: {
    hi: 'こんにちは',
    foot: 'お心当たりがない場合は、このメールを無視してください。',
    signup: [
      'MyLogistics の登録を完了してください',
      'ボタンを押してパスワードを設定し、組織を登録してください。リンクは 1 回のみ、1 時間有効です。',
      'パスワードを設定',
    ],
    reset: [
      'MyLogistics のパスワードを再設定',
      'ボタンを押して新しいパスワードを設定してください。リンクは 1 回のみ、1 時間有効です。',
      '新しいパスワードを設定',
    ],
    code: [
      'MyLogistics の確認コード',
      '再設定用メールを確認するため、マイプロフィールでこのコードを入力してください。15 分間有効です。',
      '',
    ],
    lm: [
      'MyLogistics の物流マネージャーになりました',
      'あなたは {company} の物流マネージャーになりました。ログインして 2 段階認証を設定すると作業を開始できます。',
      'MYLOGISTICS を開く',
    ],
    ld: [
      'MyLogistics の物流ディレクターになりました',
      'あなたは {company} の物流ディレクターになりました。ログインして 2 段階認証を設定すると作業を開始できます。',
      'MYLOGISTICS を開く',
    ],
    open: [
      'MyLogistics で組織の準備ができました',
      '{company} の準備ができました。ByKonsol が役割を割り当てるまで、ログインして画面をご覧いただけます。',
      'MYLOGISTICS を開く',
    ],
    info: [
      'ByKonsol から追加情報のお願い',
      '続行する前に、{company} についてもう少し情報が必要です：{reason}',
      '登録内容を更新',
    ],
    rejected: ['MyLogistics の登録について', '{company} の登録を受け付けることができませんでした：{reason}', ''],
  },
  ru: {
    hi: 'Здравствуйте',
    foot: 'Если вы этого не запрашивали, не обращайте внимания на это письмо.',
    signup: [
      'Завершите регистрацию в MyLogistics',
      'Нажмите кнопку, чтобы выбрать пароль и зарегистрировать организацию. Ссылка действует один раз в течение часа.',
      'ВЫБРАТЬ ПАРОЛЬ',
    ],
    reset: [
      'Сброс пароля MyLogistics',
      'Нажмите кнопку, чтобы выбрать новый пароль. Ссылка действует один раз в течение часа.',
      'ВЫБРАТЬ НОВЫЙ ПАРОЛЬ',
    ],
    code: [
      'Ваш код MyLogistics',
      'Введите этот код в разделе «Мой профиль», чтобы подтвердить резервную почту. Он действует 15 минут.',
      '',
    ],
    lm: [
      'Теперь вы менеджер по логистике в MyLogistics',
      'Теперь вы менеджер по логистике организации {company}. Войдите и настройте двухэтапный вход, чтобы начать работу.',
      'ОТКРЫТЬ MYLOGISTICS',
    ],
    ld: [
      'Теперь вы директор по логистике в MyLogistics',
      'Теперь вы директор по логистике организации {company}. Войдите и настройте двухэтапный вход, чтобы начать работу.',
      'ОТКРЫТЬ MYLOGISTICS',
    ],
    open: [
      'Ваша организация готова в MyLogistics',
      'Организация {company} готова. Вы можете войти и осмотреться, пока ByKonsol назначает вашу роль.',
      'ОТКРЫТЬ MYLOGISTICS',
    ],
    info: [
      'ByKonsol нужны дополнительные сведения',
      'Прежде чем продолжить, нам нужны дополнительные сведения об организации {company}: {reason}',
      'ОБНОВИТЬ РЕГИСТРАЦИЮ',
    ],
    rejected: [
      'Ваша регистрация в MyLogistics',
      'Мы не смогли принять регистрацию организации {company}: {reason}',
      '',
    ],
  },
  ko: {
    hi: '안녕하세요',
    foot: '요청하지 않으셨다면 이 이메일을 무시하세요.',
    signup: [
      'MyLogistics 가입을 완료하세요',
      '버튼을 눌러 비밀번호를 정하고 조직을 등록하세요. 링크는 한 번만, 1시간 동안 사용할 수 있습니다.',
      '비밀번호 정하기',
    ],
    reset: [
      'MyLogistics 비밀번호 재설정',
      '버튼을 눌러 새 비밀번호를 정하세요. 링크는 한 번만, 1시간 동안 사용할 수 있습니다.',
      '새 비밀번호 정하기',
    ],
    code: ['MyLogistics 코드', '복구 이메일을 확인하려면 내 프로필에 이 코드를 입력하세요. 15분 동안 유효합니다.', ''],
    lm: [
      '이제 MyLogistics 물류 관리자입니다',
      '이제 {company}의 물류 관리자입니다. 로그인하고 2단계 로그인을 설정하면 작업을 시작할 수 있습니다.',
      'MYLOGISTICS 열기',
    ],
    ld: [
      '이제 MyLogistics 물류 이사입니다',
      '이제 {company}의 물류 이사입니다. 로그인하고 2단계 로그인을 설정하면 작업을 시작할 수 있습니다.',
      'MYLOGISTICS 열기',
    ],
    open: [
      'MyLogistics에서 조직이 준비되었습니다',
      '{company}이(가) 준비되었습니다. ByKonsol이 역할을 지정하는 동안 로그인하여 둘러볼 수 있습니다.',
      'MYLOGISTICS 열기',
    ],
    info: [
      'ByKonsol에 추가 정보가 필요합니다',
      '계속하기 전에 {company}에 대한 정보가 더 필요합니다: {reason}',
      '등록 정보 수정',
    ],
    rejected: ['MyLogistics 등록 안내', '{company}의 등록을 승인할 수 없습니다: {reason}', ''],
  },
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

interface MailData {
  name?: string
  company?: string
  reason?: string
  code?: string
  link?: string
}

const p = (s: string, style = '') => `<p style="margin:0 0 16px;${style}">${s}</p>`

/** The button, and the address in words for a mail program that shows no buttons */
const buttonOf = (link: string, label: string) =>
  p(
    `<a href="${esc(link)}" style="display:inline-block;background:#0284c7;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:6px">${esc(label)}</a>`,
  ) + p(esc(link), 'font-size:12px;color:#475569;word-break:break-all')

/** Builds one e-mail in the person's language. Everything typed by a person is escaped. */
export function buildMail(kind: MailKind, language: string | null | undefined, d: MailData = {}): Mail {
  const l: Locale = isLocale(language) ? language : 'en'
  const t = MAIL_TEXTS[l]
  const [subject, line, button] = t[kind]
  const fill = (s: string) => s.replace(/\{(company|reason)\}/g, (_, k: 'company' | 'reason') => d[k] || '')
  const hello = [t.hi, d.name].filter(Boolean).join(' ') + ','
  const foot = ['signup', 'reset', 'code'].includes(kind) ? t.foot : ''
  const link = button && d.link ? d.link : ''
  const text = [hello, fill(line), d.code, link, foot].filter(Boolean).join('\n\n')
  const html =
    `<div dir="${RTL.includes(l) ? 'rtl' : 'ltr'}" lang="${l}" style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#0f172a;max-width:520px;margin:0 auto;padding:24px">` +
    p('MyLogistics', 'font-weight:700;font-size:18px') +
    p(esc(hello)) +
    p(esc(fill(line))) +
    (d.code ? p(esc(d.code), 'font-size:28px;font-weight:700;letter-spacing:6px') : '') +
    (link ? buttonOf(link, button) : '') +
    (foot ? p(esc(foot), 'font-size:13px;color:#475569') : '') +
    '</div>'
  return { subject, html, text }
}

/** The note to the Portal Super Admin when somebody registers (English, like the assistant's alerts) */
export function ownerMail(d: { name: string; email: string; company: string; held: boolean; link: string }): Mail {
  const rows = [
    `${d.name} (${d.email}) registered ${d.company}.`,
    d.held
      ? 'It looks like an organization MyLogistics already knows, so it is on hold until you decide.'
      : 'The organization is created and they can explore. Assign them as Logistics Manager or Logistics Director.',
  ]
  return {
    subject: 'New MyLogistics registration',
    text: [...rows, d.link].join('\n\n'),
    html: rows.map(r => `<p>${esc(r)}</p>`).join('') + `<p><a href="${esc(d.link)}">Open New Registrations</a></p>`,
  }
}
