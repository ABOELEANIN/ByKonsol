import { MODULE_COLORS } from '@/shared/lib/modules'
import { btnDanger, btnGhost, btnPrimary, inputStyle } from '../components/editorStyles'
import type { Phase, Template } from '../components/TemplateEditorParts'
import { usePhaseEdit } from './usePhaseEdit'
import { useStepEdit } from './useStepEdit'
import { useTplHeader } from './useTplHeader'
import { useTplPhases } from './useTplPhases'
import { useTplSaving } from './useTplSaving'
import { useTplView } from './useTplView'

/** Everything the page of one process template needs */
export function useTemplateEditor({ template: initial, phases: first }: { template: Template; phases: Phase[] }) {
  const accent = MODULE_COLORS[initial.modules?.code || ''] || '#129AF1'
  const saving = useTplSaving()
  const list = useTplPhases(initial.id, first, saving)
  const header = useTplHeader(initial, saving)
  const view = useTplView(first, list)
  const phase = usePhaseEdit(initial, saving, list)
  const step = useStepEdit(initial, saving, list)
  return {
    ...{ accent, moduleCode: initial.modules?.code || 'N/A', saving: saving.saving, msg: saving.msg },
    ...{ flash: saving.flash, inputStyle, btnPrimary: btnPrimary(accent), btnGhost, btnDanger },
    ...{ ...list, ...header, ...view, ...phase, ...step },
  }
}
export type TplEditor = ReturnType<typeof useTemplateEditor>
