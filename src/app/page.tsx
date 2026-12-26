import type { Metadata } from 'next'
import { createClient } from '@/infra/supabase/server'
import LandingView from '@/components/landing/LandingView'
import { normalize } from '@/components/landing/content'
import AssistantWidget from '@/components/landing/AssistantWidget'
import { inLanguage, menuWords } from '@/components/landing/inLanguage'
import LanguageGate, { LanguageChip } from '@/components/landing/LanguageGate'
import { cookies, headers } from 'next/headers'
import { getLocale } from '@/infra/i18n/server'
import { isLocale } from '@/infra/i18n/messages'
import { siteContents } from '@/shared/data/site'

export const metadata: Metadata = {
  description: 'End-to-end fulfilment console for logistics teams: FIN · FOU · LIN · LOU · CDZ in one platform.',
}
export const dynamic = 'force-dynamic'

const FONTS =
  'https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700;800;900&family=Exo+2:wght@300;400;500;600;700&family=Share+Tech+Mono&display=swap'

/** The assistant box texts saved in the website editor. */
type AssistantText = { enabled?: boolean; title?: string; greeting?: string }

type Saved = { content: unknown; assistant: AssistantText | null }
/** What the website editor saved; nothing when it cannot be read, so the original design is shown */
async function savedContent(): Promise<Saved> {
  try {
    const { data } = await siteContents(await createClient(), ['landing', 'assistant'])
    const of = (key: string): unknown => data?.find(r => r.key === key)?.content ?? null
    return { content: of('landing'), assistant: of('assistant') as AssistantText | null }
  } catch {
    return { content: null, assistant: null }
  }
}
/** The language the visitor chose at the gate, or nothing when the gate was not passed yet */
async function chosenLocale() {
  try {
    const kept = await cookies()
    const chosen = kept.get('byk_lang')?.value
    return isLocale(chosen) && kept.get('byk_gate')?.value === '1' ? chosen : null
  } catch {
    return null
  }
}

const GREETING =
  'Hi! I can explain how MyLogistics works and how it helps logistics teams. What would you like to know?'
type WidgetProps = { saved: AssistantText | null; theme: ReturnType<typeof normalize>['theme'] }
const Assistant = ({ saved, theme }: WidgetProps) =>
  saved?.enabled === false ? null : (
    <AssistantWidget
      title={saved?.title || 'Ask about MyLogistics'}
      theme={theme}
      greeting={saved?.greeting || GREETING}
    />
  )

export default async function Landing() {
  const { content, assistant } = await savedContent()
  const c = normalize(content)
  const nonce = (await headers()).get('x-nonce') || undefined
  const chosen = await chosenLocale()
  if (!chosen)
    return (
      <>
        <link rel="stylesheet" href={FONTS} />
        <style>{'body { margin: 0 }'}</style>
        <LanguageGate theme={c.theme} suggested={await getLocale()} />
      </>
    )
  return (
    <>
      <link rel="stylesheet" href={FONTS} />
      <style>
        {'html { scroll-behavior: smooth } body { margin: 0 } .byk-land section[id] { scroll-margin-top: 72px }'}
      </style>
      <LandingView c={inLanguage(c, chosen)} locale={chosen} words={menuWords(chosen)} />
      <LanguageChip locale={chosen} theme={c.theme} nonce={nonce} />
      <Assistant saved={assistant} theme={c.theme} />
    </>
  )
}
