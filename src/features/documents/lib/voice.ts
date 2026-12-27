import { signedInKey } from '@/infra/i18n/heldNames'
import { typedIn } from '@/infra/i18n/shown'
import { speaker } from '@/infra/i18n/speaker'
import type { ReportPart, Voice } from './printReport'

/** Asks for everything that the report has to say in that language */
export async function voiceOf(parts: ReportPart[], language: string): Promise<Voice> {
  const texts = parts.flatMap(p => p.rows.flat()).filter(v => typeof v === 'string')
  const [say, typed] = await Promise.all([speaker(language), typedIn(language, texts, signedInKey)])
  return { say, typed }
}
