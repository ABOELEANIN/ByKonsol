import { createClient } from '@/lib/supabase/server'
import { notFound, redirect } from 'next/navigation'
import { getMe } from '@/lib/me'
import TemplateEditor from './TemplateEditor'

export default async function TemplatePage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const me = await getMe()
  if (!me?.isPlatformAdmin && !me?.actingAsManager) redirect('/home')
  const supabase = await createClient()

  const { data: template } = await supabase
    .from('templates')
    .select('id, name, description, is_default, tenant_id, module_id, modules(code, name)')
    .eq('id', params.id)
    .single()
  if (!template) notFound()

  const { data: phases } = await supabase
    .from('phases')
    .select(
      'id, name, description, position, steps(id, name, description, position, is_optional, is_external, is_milestone, sla_hours, sender_party, lsp_role)',
    )
    .eq('template_id', params.id)
    .order('position')

  const allPhases = (phases || []).map((p: any) => ({
    ...p,
    steps: Array.isArray(p.steps) ? [...p.steps].sort((a: any, b: any) => (a.position || 0) - (b.position || 0)) : [],
  }))

  return <TemplateEditor template={template as any} phases={allPhases} />
}
