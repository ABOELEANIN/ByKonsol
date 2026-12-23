import { newId, type SectionOf } from '../content'
import { ItemTools } from '../LandingParts'
import { cardEditor, Field } from './Field'
import type { SectionProps } from './sectionProps'

/** Small cards with a code and a name */
export function ZonesSection({ s, si, editor, accent }: SectionProps<SectionOf<'zones'>>) {
  const { edit, set } = editor
  const add = () => set(x => void x.items.push({ id: newId('z'), code: 'NEW', name: 'Item name', color: accent }))
  return (
    <div className="cdz-inner">
      <Field as="p" className="section-label" hint="Section label" of={s} name="label" editor={editor} />
      <Field as="h2" className="section-title" hint="Section title" of={s} name="title" editor={editor} />
      <Field as="p" className="cdz-sub" multiline hint="Section introduction" of={s} name="sub" editor={editor} />
      <div className="cdz-grid">
        {s.items.map((z, i) => {
          const card = { of: z, editor: cardEditor(editor, i) }
          const tools = { si, idx: i, count: s.items.length, color: z.color }
          return (
            <div key={z.id} className="cdz-card">
              {edit && <ItemTools edit={edit} {...tools} onRemoveLabel="Remove item" />}
              <Field as="div" className="cdz-code" style={{ color: z.color }} hint="Code" name="code" {...card} />
              <Field as="div" className="cdz-name" hint="Name" name="name" {...card} />
            </div>
          )
        })}
        {edit && (
          <button type="button" className="lv-add-card" onClick={add}>
            + Add
          </button>
        )}
      </div>
    </div>
  )
}
