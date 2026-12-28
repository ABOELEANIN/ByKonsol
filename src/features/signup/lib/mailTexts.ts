// Account e-mails in the 12 portal languages. Kept here, not in the screen dictionaries: e-mails are written on the server.
import { isLocale, RTL, type Locale } from '@/infra/i18n/messages'

export interface Mail {
  subject: string
  html: string
  text: string
}
export type MailKind =
  | 'signup'
  | 'reset'
  | 'code'
  | 'lm'
  | 'ld'
  | 'open'
  | 'info'
  | 'rejected'
  | 'tender'
  | 'comparison'
  | 'load'
  | 'booking'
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
      'OPEN MyLogistics',
    ],
    ld: [
      'You are now a Logistics Director in MyLogistics',
      'You are now a Logistics Director for {company}. Sign in and set up two-step sign-in to start working.',
      'OPEN MyLogistics',
    ],
    open: [
      'Your organization is ready in MyLogistics',
      '{company} is ready. You can sign in and explore while ByKONSOL assigns your role.',
      'OPEN MyLogistics',
    ],
    info: [
      'ByKONSOL needs more information',
      'We need a little more information about {company} before we can continue: {reason}',
      'UPDATE YOUR REGISTRATION',
    ],
    rejected: ['Your MyLogistics registration', 'We could not accept the registration of {company}: {reason}', ''],
    tender: [
      'Request for a spot quote',
      '{company} asks your organization for a spot quote. Tender: {number}. Answer until: {until}. Sign in to the portal and fill in every field with your own quote reference.',
      'OPEN THE REQUEST',
    ],
    comparison: [
      'A comparison of quotes waits for your approval',
      '{company}: the Logistics team compared the quotes of tender {number} and selected one. Open the comparison to approve or refuse it.',
      'OPEN THE COMPARISON',
    ],
    load: [
      'A shipment waits for one service provider',
      '{company}: the shipping requests {number} have more than one service provider. Compare them and assign one; then the shipment gets its number.',
      'ASSIGN THE SERVICE PROVIDER',
    ],
    booking: [
      'A booking is requested from you',
      '{company} asks your organization for the booking of shipment {number}. Sign in to the portal to confirm the details or fill them in.',
      'OPEN THE REQUEST',
    ],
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
      'مؤسسة {company} جاهزة. يمكنك تسجيل الدخول والاستكشاف إلى أن يحدد ByKONSOL دورك.',
      'افتح MyLogistics',
    ],
    info: [
      'يحتاج ByKONSOL إلى مزيد من المعلومات',
      'نحتاج إلى معلومات إضافية عن {company} قبل المتابعة: {reason}',
      'حدّث تسجيلك',
    ],
    rejected: ['تسجيلك في MyLogistics', 'لم نتمكن من قبول تسجيل {company}: {reason}', ''],
    tender: [
      'طلب عرض سعر فوري',
      'تطلب {company} من مؤسستكم عرض سعر فوري. رقم المناقصة: {number}. الرد حتى: {until}. سجّل الدخول إلى البوابة واملأ جميع الحقول مع الرقم المرجعي الخاص بعرضكم.',
      'افتح الطلب',
    ],
    comparison: [
      'مقارنة عروض أسعار تنتظر موافقتك',
      '{company}: قارن فريق اللوجستيات عروض المناقصة {number} واختار أحدها. افتح المقارنة للموافقة عليها أو رفضها.',
      'افتح المقارنة',
    ],
    load: [
      'شحنة تنتظر تعيين مقدم خدمة واحد',
      '{company}: لطلبات الشحن {number} أكثر من مقدم خدمة. قارن بينهم وعيّن واحدًا، وبعدها تحصل الشحنة على رقمها.',
      'تعيين مقدم الخدمة',
    ],
    booking: [
      'مطلوب منكم حجز',
      'تطلب {company} من مؤسستكم حجز الشحنة {number}. سجّل الدخول إلى البوابة لتأكيد التفاصيل أو ملئها.',
      'افتح الطلب',
    ],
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
      'MyLogistics’i AÇ',
    ],
    ld: [
      'Artık MyLogistics Lojistik Direktörüsünüz',
      'Artık {company} için Lojistik Direktörüsünüz. Çalışmaya başlamak için giriş yapın ve iki adımlı girişi kurun.',
      'MyLogistics’i AÇ',
    ],
    open: [
      'Kuruluşunuz MyLogistics’te hazır',
      '{company} hazır. ByKONSOL rolünüzü atarken giriş yapıp keşfedebilirsiniz.',
      'MyLogistics’i AÇ',
    ],
    info: [
      'ByKONSOL daha fazla bilgi istiyor',
      'Devam etmeden önce {company} hakkında biraz daha bilgiye ihtiyacımız var: {reason}',
      'KAYDINIZI GÜNCELLEYİN',
    ],
    rejected: ['MyLogistics kaydınız', '{company} kaydını kabul edemedik: {reason}', ''],
    tender: [
      'Spot fiyat teklifi talebi',
      '{company}, kuruluşunuzdan spot fiyat teklifi istiyor. İhale: {number}. Son yanıt zamanı: {until}. Portalda oturum açın ve kendi teklif referansınızla tüm alanları doldurun.',
      'TALEBİ AÇ',
    ],
    comparison: [
      'Bir teklif karşılaştırması onayınızı bekliyor',
      '{company}: Lojistik ekibi {number} numaralı ihalenin tekliflerini karşılaştırdı ve birini seçti. Onaylamak veya reddetmek için karşılaştırmayı açın.',
      'KARŞILAŞTIRMAYI AÇ',
    ],
    load: [
      'Bir sevkiyat tek bir hizmet sağlayıcı bekliyor',
      '{company}: {number} sevkiyat taleplerinin birden fazla hizmet sağlayıcısı var. Karşılaştırın ve birini atayın; ardından sevkiyat numarasını alır.',
      'HİZMET SAĞLAYICIYI ATA',
    ],
    booking: [
      'Sizden bir rezervasyon isteniyor',
      '{company}, kuruluşunuzdan {number} sevkiyatı için rezervasyon istiyor. Ayrıntıları onaylamak veya doldurmak için portalda oturum açın.',
      'TALEBİ AÇ',
    ],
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
      'OUVRIR MyLogistics',
    ],
    ld: [
      'Vous êtes maintenant Directeur logistique dans MyLogistics',
      'Vous êtes maintenant Directeur logistique pour {company}. Connectez-vous et activez la connexion en deux étapes pour commencer.',
      'OUVRIR MyLogistics',
    ],
    open: [
      'Votre organisation est prête dans MyLogistics',
      '{company} est prête. Vous pouvez vous connecter et explorer pendant que ByKONSOL attribue votre rôle.',
      'OUVRIR MyLogistics',
    ],
    info: [
      'ByKONSOL a besoin de plus d’informations',
      'Il nous faut quelques informations de plus sur {company} avant de continuer : {reason}',
      'METTRE À JOUR VOTRE INSCRIPTION',
    ],
    rejected: [
      'Votre inscription à MyLogistics',
      'Nous n’avons pas pu accepter l’inscription de {company} : {reason}',
      '',
    ],
    tender: [
      'Demande de cotation spot',
      '{company} demande une cotation spot à votre organisation. Appel d’offres : {number}. Réponse avant : {until}. Connectez-vous au portail et remplissez tous les champs avec votre propre référence de cotation.',
      'OUVRIR LA DEMANDE',
    ],
    comparison: [
      'Une comparaison de cotations attend votre approbation',
      '{company} : l’équipe logistique a comparé les cotations de l’appel d’offres {number} et en a choisi une. Ouvrez la comparaison pour l’approuver ou la refuser.',
      'OUVRIR LA COMPARAISON',
    ],
    load: [
      'Une expédition attend un seul prestataire',
      '{company} : les demandes d’expédition {number} ont plusieurs prestataires. Comparez-les et désignez-en un ; l’expédition reçoit ensuite son numéro.',
      'DÉSIGNER LE PRESTATAIRE',
    ],
    booking: [
      'Une réservation vous est demandée',
      '{company} demande à votre organisation la réservation de l’expédition {number}. Connectez-vous au portail pour confirmer les détails ou les remplir.',
      'OUVRIR LA DEMANDE',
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
      'ABRIR MyLogistics',
    ],
    ld: [
      'Ahora es Director de Logística en MyLogistics',
      'Ahora es Director de Logística de {company}. Inicie sesión y active el acceso en dos pasos para empezar a trabajar.',
      'ABRIR MyLogistics',
    ],
    open: [
      'Su organización está lista en MyLogistics',
      '{company} está lista. Puede iniciar sesión y explorar mientras ByKONSOL asigna su función.',
      'ABRIR MyLogistics',
    ],
    info: [
      'ByKONSOL necesita más información',
      'Necesitamos algo más de información sobre {company} antes de continuar: {reason}',
      'ACTUALIZAR SU REGISTRO',
    ],
    rejected: ['Su registro en MyLogistics', 'No hemos podido aceptar el registro de {company}: {reason}', ''],
    tender: [
      'Solicitud de cotización spot',
      '{company} solicita a su organización una cotización spot. Licitación: {number}. Responder hasta: {until}. Inicie sesión en el portal y rellene todos los campos con su propia referencia de cotización.',
      'ABRIR LA SOLICITUD',
    ],
    comparison: [
      'Una comparación de cotizaciones espera su aprobación',
      '{company}: el equipo de logística comparó las cotizaciones de la licitación {number} y eligió una. Abra la comparación para aprobarla o rechazarla.',
      'ABRIR LA COMPARACIÓN',
    ],
    load: [
      'Un envío espera un único proveedor de servicios',
      '{company}: las solicitudes de envío {number} tienen más de un proveedor de servicios. Compárelos y asigne uno; después el envío recibe su número.',
      'ASIGNAR EL PROVEEDOR',
    ],
    booking: [
      'Se le solicita una reserva',
      '{company} solicita a su organización la reserva del envío {number}. Inicie sesión en el portal para confirmar los detalles o completarlos.',
      'ABRIR LA SOLICITUD',
    ],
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
      '打开 MyLogistics',
    ],
    ld: [
      '您已成为 MyLogistics 物流总监',
      '您现在是 {company} 的物流总监。请登录并设置两步登录以开始工作。',
      '打开 MyLogistics',
    ],
    open: [
      '您的组织已在 MyLogistics 中就绪',
      '{company} 已就绪。在 ByKONSOL 为您分配角色期间，您可以登录并浏览。',
      '打开 MyLogistics',
    ],
    info: ['ByKONSOL 需要更多信息', '在继续之前，我们需要更多关于 {company} 的信息：{reason}', '更新您的注册信息'],
    rejected: ['您的 ByKONSOL 注册', '我们无法接受 {company} 的注册：{reason}', ''],
    tender: [
      '即期报价请求',
      '{company} 请贵组织提供即期报价。招标编号：{number}。回复截止时间：{until}。请登录门户，填写所有字段以及贵方自己的报价编号。',
      '打开请求',
    ],
    comparison: [
      '一份报价比较等待您批准',
      '{company}：物流团队已比较招标 {number} 的报价并选择了其中一份。请打开比较进行批准或拒绝。',
      '打开比较',
    ],
    load: [
      '一票货物等待指定一家服务商',
      '{company}：发货申请 {number} 有多家服务商。请比较并指定一家，之后该票货物将获得编号。',
      '指定服务商',
    ],
    booking: [
      '有订舱请求等待您处理',
      '{company} 请求贵组织为货件 {number} 订舱。请登录门户确认或填写详细信息。',
      '打开请求',
    ],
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
      'MyLogistics ÖFFNEN',
    ],
    ld: [
      'Sie sind jetzt Logistikdirektor in MyLogistics',
      'Sie sind jetzt Logistikdirektor für {company}. Melden Sie sich an und richten Sie die Anmeldung in zwei Schritten ein, um zu beginnen.',
      'MyLogistics ÖFFNEN',
    ],
    open: [
      'Ihre Organisation ist in MyLogistics bereit',
      '{company} ist bereit. Sie können sich anmelden und sich umsehen, während ByKONSOL Ihre Rolle zuweist.',
      'MyLogistics ÖFFNEN',
    ],
    info: [
      'ByKONSOL benötigt weitere Angaben',
      'Wir benötigen noch einige Angaben zu {company}, bevor wir fortfahren können: {reason}',
      'REGISTRIERUNG AKTUALISIEREN',
    ],
    rejected: [
      'Ihre MyLogistics-Registrierung',
      'Wir konnten die Registrierung von {company} nicht annehmen: {reason}',
      '',
    ],
    tender: [
      'Anfrage für ein Spot-Angebot',
      '{company} bittet Ihre Organisation um ein Spot-Angebot. Ausschreibung: {number}. Antwort bis: {until}. Melden Sie sich im Portal an und füllen Sie alle Felder mit Ihrer eigenen Angebotsreferenz aus.',
      'ANFRAGE ÖFFNEN',
    ],
    comparison: [
      'Ein Vergleich von Angeboten wartet auf Ihre Genehmigung',
      '{company}: Das Logistikteam hat die Angebote der Ausschreibung {number} verglichen und eines ausgewählt. Öffnen Sie den Vergleich, um ihn zu genehmigen oder abzulehnen.',
      'VERGLEICH ÖFFNEN',
    ],
    load: [
      'Eine Sendung wartet auf einen Dienstleister',
      '{company}: Die Versandanfragen {number} haben mehr als einen Dienstleister. Vergleichen Sie und bestimmen Sie einen; danach erhält die Sendung ihre Nummer.',
      'DIENSTLEISTER BESTIMMEN',
    ],
    booking: [
      'Eine Buchung wird bei Ihnen angefragt',
      '{company} bittet Ihre Organisation um die Buchung der Sendung {number}. Melden Sie sich im Portal an, um die Angaben zu bestätigen oder auszufüllen.',
      'ANFRAGE ÖFFNEN',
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
      'MyLogistics खोलें',
    ],
    ld: [
      'अब आप MyLogistics में लॉजिस्टिक्स डायरेक्टर हैं',
      'अब आप {company} के लॉजिस्टिक्स डायरेक्टर हैं। काम शुरू करने के लिए साइन इन करें और दो-चरणीय साइन-इन सेट करें।',
      'MyLogistics खोलें',
    ],
    open: [
      'आपका संगठन MyLogistics में तैयार है',
      '{company} तैयार है। जब तक ByKONSOL आपकी भूमिका तय करता है, आप साइन इन करके देख सकते हैं।',
      'MyLogistics खोलें',
    ],
    info: [
      'ByKONSOL को और जानकारी चाहिए',
      'आगे बढ़ने से पहले हमें {company} के बारे में थोड़ी और जानकारी चाहिए: {reason}',
      'अपना पंजीकरण अपडेट करें',
    ],
    rejected: ['आपका MyLogistics पंजीकरण', 'हम {company} का पंजीकरण स्वीकार नहीं कर सके: {reason}', ''],
    tender: [
      'स्पॉट कोटेशन का अनुरोध',
      '{company} आपके संगठन से स्पॉट कोटेशन माँगता है। निविदा: {number}। उत्तर की अंतिम तिथि: {until}। पोर्टल में साइन इन करें और अपने कोटेशन संदर्भ के साथ हर फ़ील्ड भरें।',
      'अनुरोध खोलें',
    ],
    comparison: [
      'कोटेशन की एक तुलना आपकी मंज़ूरी की प्रतीक्षा में है',
      '{company}: लॉजिस्टिक्स टीम ने टेंडर {number} के कोटेशन की तुलना की और एक चुना। मंज़ूर या अस्वीकार करने के लिए तुलना खोलें।',
      'तुलना खोलें',
    ],
    load: [
      'एक शिपमेंट एक सेवा प्रदाता की प्रतीक्षा में है',
      '{company}: शिपिंग अनुरोध {number} के एक से अधिक सेवा प्रदाता हैं। तुलना करके एक को नियुक्त करें; फिर शिपमेंट को उसका नंबर मिलेगा।',
      'सेवा प्रदाता नियुक्त करें',
    ],
    booking: [
      'आपसे एक बुकिंग का अनुरोध है',
      '{company} आपके संगठन से शिपमेंट {number} की बुकिंग का अनुरोध करता है। विवरण की पुष्टि करने या उन्हें भरने के लिए पोर्टल में साइन इन करें।',
      'अनुरोध खोलें',
    ],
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
      'ABRIR O MyLogistics',
    ],
    ld: [
      'Você agora é Diretor de Logística no MyLogistics',
      'Você agora é Diretor de Logística da {company}. Entre e configure o acesso em duas etapas para começar a trabalhar.',
      'ABRIR O MyLogistics',
    ],
    open: [
      'Sua organização está pronta no MyLogistics',
      '{company} está pronta. Você pode entrar e explorar enquanto o ByKONSOL define sua função.',
      'ABRIR O MyLogistics',
    ],
    info: [
      'O ByKONSOL precisa de mais informações',
      'Precisamos de mais algumas informações sobre {company} antes de continuar: {reason}',
      'ATUALIZAR SEU CADASTRO',
    ],
    rejected: ['Seu cadastro no MyLogistics', 'Não foi possível aceitar o cadastro de {company}: {reason}', ''],
    tender: [
      'Pedido de cotação spot',
      '{company} pede à sua organização uma cotação spot. Licitação: {number}. Responder até: {until}. Entre no portal e preencha todos os campos com a sua própria referência de cotação.',
      'ABRIR O PEDIDO',
    ],
    comparison: [
      'Uma comparação de cotações aguarda a sua aprovação',
      '{company}: a equipe de logística comparou as cotações da licitação {number} e selecionou uma. Abra a comparação para aprovar ou recusar.',
      'ABRIR A COMPARAÇÃO',
    ],
    load: [
      'Um embarque aguarda um único prestador de serviços',
      '{company}: os pedidos de embarque {number} têm mais de um prestador de serviços. Compare-os e designe um; depois o embarque recebe o seu número.',
      'DESIGNAR O PRESTADOR',
    ],
    booking: [
      'Uma reserva é solicitada a você',
      '{company} solicita à sua organização a reserva do embarque {number}. Entre no portal para confirmar os detalhes ou preenchê-los.',
      'ABRIR A SOLICITAÇÃO',
    ],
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
      'MyLogistics を開く',
    ],
    ld: [
      'MyLogistics の物流ディレクターになりました',
      'あなたは {company} の物流ディレクターになりました。ログインして 2 段階認証を設定すると作業を開始できます。',
      'MyLogistics を開く',
    ],
    open: [
      'MyLogistics で組織の準備ができました',
      '{company} の準備ができました。ByKONSOL が役割を割り当てるまで、ログインして画面をご覧いただけます。',
      'MyLogistics を開く',
    ],
    info: [
      'ByKONSOL から追加情報のお願い',
      '続行する前に、{company} についてもう少し情報が必要です：{reason}',
      '登録内容を更新',
    ],
    rejected: ['MyLogistics の登録について', '{company} の登録を受け付けることができませんでした：{reason}', ''],
    tender: [
      'スポット見積の依頼',
      '{company} が貴組織にスポット見積を依頼しています。入札番号: {number}。回答期限: {until}。ポータルにサインインし、貴社の見積番号とすべての項目を入力してください。',
      '依頼を開く',
    ],
    comparison: [
      '見積りの比較があなたの承認を待っています',
      '{company}：物流チームが入札 {number} の見積りを比較し、1件を選びました。比較を開いて承認または却下してください。',
      '比較を開く',
    ],
    load: [
      '貨物がサービス業者の決定を待っています',
      '{company}：出荷依頼 {number} には複数のサービス業者があります。比較して1社を指定すると、貨物に番号が付きます。',
      'サービス業者を指定',
    ],
    booking: [
      'ブッキングの依頼があります',
      '{company} が貴組織に貨物 {number} のブッキングを依頼しています。ポータルにサインインして、内容を確認するか入力してください。',
      '依頼を開く',
    ],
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
      'ОТКРЫТЬ MyLogistics',
    ],
    ld: [
      'Теперь вы директор по логистике в MyLogistics',
      'Теперь вы директор по логистике организации {company}. Войдите и настройте двухэтапный вход, чтобы начать работу.',
      'ОТКРЫТЬ MyLogistics',
    ],
    open: [
      'Ваша организация готова в MyLogistics',
      'Организация {company} готова. Вы можете войти и осмотреться, пока ByKONSOL назначает вашу роль.',
      'ОТКРЫТЬ MyLogistics',
    ],
    info: [
      'ByKONSOL нужны дополнительные сведения',
      'Прежде чем продолжить, нам нужны дополнительные сведения об организации {company}: {reason}',
      'ОБНОВИТЬ РЕГИСТРАЦИЮ',
    ],
    rejected: [
      'Ваша регистрация в MyLogistics',
      'Мы не смогли принять регистрацию организации {company}: {reason}',
      '',
    ],
    tender: [
      'Запрос спот-предложения',
      '{company} запрашивает у вашей организации спот-предложение. Тендер: {number}. Ответить до: {until}. Войдите в портал и заполните все поля, указав собственный номер предложения.',
      'ОТКРЫТЬ ЗАПРОС',
    ],
    comparison: [
      'Сравнение предложений ждёт вашего утверждения',
      '{company}: команда логистики сравнила предложения по тендеру {number} и выбрала одно. Откройте сравнение, чтобы утвердить или отклонить его.',
      'ОТКРЫТЬ СРАВНЕНИЕ',
    ],
    load: [
      'Отправка ждёт назначения одного поставщика услуг',
      '{company}: у заявок на отправку {number} несколько поставщиков услуг. Сравните их и назначьте одного; после этого отправка получит номер.',
      'НАЗНАЧИТЬ ПОСТАВЩИКА УСЛУГ',
    ],
    booking: [
      'У вас запрашивают бронирование',
      '{company} запрашивает у вашей организации бронирование отправки {number}. Войдите в портал, чтобы подтвердить данные или заполнить их.',
      'ОТКРЫТЬ ЗАПРОС',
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
      'MyLogistics 열기',
    ],
    ld: [
      '이제 MyLogistics 물류 이사입니다',
      '이제 {company}의 물류 이사입니다. 로그인하고 2단계 로그인을 설정하면 작업을 시작할 수 있습니다.',
      'MyLogistics 열기',
    ],
    open: [
      'MyLogistics에서 조직이 준비되었습니다',
      '{company}이(가) 준비되었습니다. ByKonsol이 역할을 지정하는 동안 로그인하여 둘러볼 수 있습니다.',
      'MyLogistics 열기',
    ],
    info: [
      'ByKonsol에 추가 정보가 필요합니다',
      '계속하기 전에 {company}에 대한 정보가 더 필요합니다: {reason}',
      '등록 정보 수정',
    ],
    rejected: ['MyLogistics 등록 안내', '{company}의 등록을 승인할 수 없습니다: {reason}', ''],
    tender: [
      '스팟 견적 요청',
      '{company}에서 귀 조직에 스팟 견적을 요청합니다. 입찰 번호: {number}. 회신 기한: {until}. 포털에 로그인하여 귀사의 견적 번호와 모든 항목을 입력하세요.',
      '요청 열기',
    ],
    comparison: [
      '견적 비교가 승인을 기다리고 있습니다',
      '{company}: 물류팀이 입찰 {number}의 견적을 비교하고 하나를 선택했습니다. 비교를 열어 승인하거나 거부하세요.',
      '비교 열기',
    ],
    load: [
      '화물이 서비스 업체 지정을 기다리고 있습니다',
      '{company}: 선적 요청 {number}에 서비스 업체가 둘 이상 있습니다. 비교하여 하나를 지정하면 화물에 번호가 부여됩니다.',
      '서비스 업체 지정',
    ],
    booking: [
      '예약 요청이 도착했습니다',
      '{company}이(가) 귀 조직에 선적 {number}의 예약을 요청합니다. 포털에 로그인하여 세부 정보를 확인하거나 입력하세요.',
      '요청 열기',
    ],
  },
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

interface MailData {
  name?: string
  company?: string
  reason?: string
  number?: string
  until?: string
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
  const fill = (s: string) =>
    s.replace(/\{(company|reason|number|until)\}/g, (_, k: 'company' | 'reason' | 'number' | 'until') => d[k] || '')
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
