// The words a visitor sees first, in the 11 other languages. They come with the page, so nobody sees them in English first.
// All other texts are translated in the browser (src/infra/i18n/AutoTranslate.tsx).
import type { Locale } from '@/infra/i18n/messages'
import type { LandingContent } from './content'
import type { MenuWords } from './LandingView'

const EN = [
  'Free',
  'for logistics directors and managers.',
  'Get started free',
  'Try the demo',
  'Workspace',
  'Shipping',
  'Customs',
  'Cost calculator',
  'Platform',
  'Log In',
  'Request Demo',
  'Menu',
]

const WORDS: Record<Exclude<Locale, 'en'>, string[]> = {
  ar: [
    'مجانًا',
    'لمديري الخدمات اللوجستية ورؤساء قطاعاتها.',
    'ابدأ مجانًا',
    'جرّب العرض',
    'مساحة العمل',
    'الشحن',
    'الجمارك',
    'حاسبة التكلفة',
    'المنصة',
    'تسجيل الدخول',
    'اطلب عرضًا',
    'القائمة',
  ],
  tr: [
    'Ücretsiz',
    '— lojistik direktörleri ve müdürleri için.',
    'Ücretsiz başla',
    'Demoyu dene',
    'Çalışma alanı',
    'Sevkiyat',
    'Gümrük',
    'Maliyet hesabı',
    'Platform',
    'Giriş yap',
    'Demo iste',
    'Menü',
  ],
  fr: [
    'Gratuit',
    'pour les directeurs et responsables logistiques.',
    'Commencer gratuitement',
    'Essayer la démo',
    'Espace de travail',
    'Expédition',
    'Douane',
    'Calcul des coûts',
    'Plateforme',
    'Connexion',
    'Demander une démo',
    'Menu',
  ],
  es: [
    'Gratis',
    'para directores y gerentes de logística.',
    'Empezar gratis',
    'Probar la demo',
    'Espacio de trabajo',
    'Envíos',
    'Aduanas',
    'Calculadora de costes',
    'Plataforma',
    'Iniciar sesión',
    'Solicitar demo',
    'Menú',
  ],
  'zh-CN': [
    '免费',
    '面向物流总监和物流经理。',
    '免费开始',
    '试用演示',
    '工作区',
    '运输',
    '海关',
    '成本计算器',
    '平台',
    '登录',
    '申请演示',
    '菜单',
  ],
  de: [
    'Kostenlos',
    'für Logistikdirektoren und Logistikmanager.',
    'Kostenlos starten',
    'Demo testen',
    'Arbeitsbereich',
    'Versand',
    'Zoll',
    'Kostenrechner',
    'Plattform',
    'Anmelden',
    'Demo anfordern',
    'Menü',
  ],
  hi: [
    'निःशुल्क',
    'लॉजिस्टिक्स निदेशकों और प्रबंधकों के लिए।',
    'मुफ़्त शुरू करें',
    'डेमो आज़माएँ',
    'कार्यक्षेत्र',
    'शिपिंग',
    'सीमा शुल्क',
    'लागत कैलकुलेटर',
    'प्लैटफ़ॉर्म',
    'लॉग इन करें',
    'डेमो माँगें',
    'मेन्यू',
  ],
  pt: [
    'Grátis',
    'para diretores e gerentes de logística.',
    'Começar grátis',
    'Testar a demonstração',
    'Espaço de trabalho',
    'Envios',
    'Alfândega',
    'Calculadora de custos',
    'Plataforma',
    'Entrar',
    'Solicitar demonstração',
    'Menu',
  ],
  ja: [
    '無料',
    '物流部長・物流マネージャー向け。',
    '無料で始める',
    'デモを試す',
    'ワークスペース',
    '配送',
    '通関',
    'コスト計算',
    'プラットフォーム',
    'ログイン',
    'デモを依頼',
    'メニュー',
  ],
  ru: [
    'Бесплатно',
    'для директоров и менеджеров по логистике.',
    'Начать бесплатно',
    'Попробовать демо',
    'Рабочая область',
    'Доставка',
    'Таможня',
    'Калькулятор затрат',
    'Платформа',
    'Войти',
    'Запросить демо',
    'Меню',
  ],
  ko: [
    '무료',
    '물류 총괄 책임자 및 물류 관리자 대상',
    '무료로 시작',
    '데모 체험',
    '작업 공간',
    '배송',
    '통관',
    '비용 계산기',
    '플랫폼',
    '로그인',
    '데모 요청',
    '메뉴',
  ],
}

/** These words in the language of the visitor; words of the page's owner stay as they are. */
export function firstWords(locale: Locale) {
  return (text: string) => (locale === 'en' ? text : (WORDS[locale][EN.indexOf(text)] ?? text))
}

/** The page for one visitor. The website editor always gets the page as it was written. */
export function inLanguage(c: LandingContent, locale: Locale): LandingContent {
  const say = firstWords(locale)
  const button = <L extends { label: string }>(l: L): L => ({ ...l, label: say(l.label) })
  return {
    ...c,
    nav: { login: button(c.nav.login), cta: button(c.nav.cta) },
    hero: {
      ...c.hero,
      title1: say(c.hero.title1),
      title2: say(c.hero.title2),
      primary: button(c.hero.primary),
      secondary: button(c.hero.secondary),
    },
    sections: c.sections.map(s => ({
      ...s,
      title: say(s.title),
      navLabel: say(s.navLabel),
      ...(s.type === 'cta' && { primary: button(s.primary), secondary: button(s.secondary) }),
    })),
  }
}

export function menuWords(locale: Locale): MenuWords {
  const say = firstWords(locale)
  return { menu: say('Menu'), workspace: say('Workspace'), cost: say('Cost calculator') }
}
