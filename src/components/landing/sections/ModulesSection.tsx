import type { CSSProperties } from 'react'
import { newId, type ModuleItem, type SectionOf } from '../content'
import { ItemTools, T } from '../LandingParts'
import { cardEditor, Field, type Editor } from './Field'
import type { SectionProps } from './sectionProps'

/** The points of a card; an emptied point goes away */
function Points({ m, editor }: { m: ModuleItem; editor: Editor<ModuleItem> }) {
  const { edit, set } = editor
  return (
    <ul className="module-features">
      {m.features.map((f, fi) => (
        <li key={fi} className="module-feature">
          <span className="feature-dot" />
          <T
            v={f}
            edit={edit}
            hint="Point"
            on={v => set(x => void (v ? x.features.splice(fi, 1, v) : x.features.splice(fi, 1)))}
          />
        </li>
      ))}
      {edit && (
        <li>
          <button type="button" className="lv-add-inline" onClick={() => set(x => void x.features.push('New point'))}>
            + Add point
          </button>
        </li>
      )}
    </ul>
  )
}

/** Cards with a code, a text and points */
export function ModulesSection({ s, si, editor, accent }: SectionProps<SectionOf<'modules'>>) {
  const { edit, set } = editor
  const add = () =>
    set(x => {
      x.items.push({
        ...{ id: newId('m'), code: 'CODE · NAME', name: 'New card', color: accent, features: ['First point'] },
        desc: 'Describe what this does for the customer.',
      })
    })
  return (
    <>
      <Field as="p" className="section-label" hint="Section label" of={s} name="label" editor={editor} />
      <Field as="h2" className="section-title" hint="Section title" of={s} name="title" editor={editor} />
      <div className="modules-grid">
        {s.items.map((m, i) => {
          const card = { of: m, editor: cardEditor(editor, i) }
          const tools = { si, idx: i, count: s.items.length, color: m.color }
          return (
            <article key={m.id} className="module-card" style={{ '--c': m.color } as CSSProperties}>
              {edit && <ItemTools edit={edit} {...tools} onRemoveLabel="Remove card" />}
              <Field as="div" className="module-code" hint="Card code" name="code" {...card} />
              <Field as="h3" className="module-name" hint="Card title" name="name" {...card} />
              <Field as="p" className="module-desc" multiline hint="Card text" name="desc" {...card} />
              <Points m={m} editor={card.editor} />
            </article>
          )
        })}
        {edit && (
          <button type="button" className="lv-add-card" onClick={add}>
            + Add card
          </button>
        )}
      </div>
    </>
  )
}
