import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import LandingView from '@/components/landing/LandingView'
import { normalize } from '@/components/landing/content'
import AssistantWidget from '@/components/landing/AssistantWidget'
import LanguageGate, { LanguageChip } from '@/components/landing/LanguageGate'
import { cookies } from 'next/headers'
import { getLocale } from '@/lib/i18n/server'
import { isLocale } from '@/lib/i18n/messages'

export const metadata: Metadata = {
  description: 'End-to-end fulfilment console for logistics teams: FIN · FOU · LIN · LOU · CDZ in one platform.',
}
export const dynamic = 'force-dynamic'

const FONTS =
  'https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700;900&family=Exo+2:wght@300;400;500;600;700&family=Share+Tech+Mono&display=swap'

export default async function Landing() {
  let content: any = null,
    assistant: any = null
  try {
    const supabase = await createClient()
    const { data } = await supabase.from('site_content').select('key, content').in('key', ['landing', 'assistant'])
    content = (data || []).find((r: any) => r.key === 'landing')?.content ?? null
    assistant = (data || []).find((r: any) => r.key === 'assistant')?.content ?? null
  } catch {
    /* fall back to the original design */
  }
  const c = normalize(content)
  let chosen: string | undefined
  let seen = false
  try {
    chosen = (await cookies()).get('byk_lang')?.value
    seen = (await cookies()).get('byk_gate')?.value === '1'
  } catch {}
  if (!isLocale(chosen) || !seen)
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
      <LandingView c={c} />
      <LanguageChip locale={chosen} theme={c.theme} />
      {assistant?.enabled !== false && (
        <AssistantWidget
          title={assistant?.title || 'Ask about ByKONSOL'}
          theme={c.theme}
          greeting={
            assistant?.greeting ||
            'Hi! I can explain how ByKONSOL works and how it helps logistics teams. What would you like to know?'
          }
        />
      )}
    </>
  )
}
