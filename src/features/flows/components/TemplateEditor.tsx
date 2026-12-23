'use client'
import { Phase, Template } from './TemplateEditorParts'
import { useTemplateEditor } from '../hooks/useTemplateEditor'
import TplTop from './TplTop'
import TplBody from './TplBody'

export default function TemplateEditor({
  template: initialTemplate,
  phases: initialPhases,
}: {
  template: Template
  phases: Phase[]
}) {
  const m = useTemplateEditor({ template: initialTemplate, phases: initialPhases })
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <TplTop m={m} />
      <TplBody m={m} />
    </div>
  )
}
