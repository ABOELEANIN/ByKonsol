import { createClient } from '@/infra/supabase/server'
import { notFound } from 'next/navigation'
import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { TemplateEditor } from '@/features/flows'
import { templateById, templatePhases } from '@/features/flows/pages'
import { found, needed } from '@/shared/lib/answers'

export default async function TemplatePage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const me = await getMe()
  if (!me?.canBuildProcesses) redirect('/home')
  const supabase = await createClient()

  const template = found(await templateById(supabase, params.id))
  if (!template) notFound()

  const phases = needed(await templatePhases(supabase, params.id))

  const allPhases = (phases || []).map(p => ({
    ...p,
    steps: Array.isArray(p.steps) ? [...p.steps].sort((a, b) => (a.position || 0) - (b.position || 0)) : [],
  }))

  return <TemplateEditor template={template} phases={allPhases} />
}
