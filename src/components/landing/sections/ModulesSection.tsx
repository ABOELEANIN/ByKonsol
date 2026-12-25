import { useState, type CSSProperties } from 'react'
import type { ModuleItem, SectionOf } from '../content'
import { newId } from '../editing'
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

/** One shipment of this kind, step by step */
function Example({ m, editor }: { m: ModuleItem; editor: Editor<ModuleItem> }) {
  const { edit, set } = editor
  if (!m.example) return null
  const { scene, steps } = m.example
  const put = (change: (example: NonNullable<ModuleItem['example']>) => void) =>
    set(x => x.example && change(x.example))
  return (
    <div className="workflow">
      <p className="section-label">Example</p>
      <T as="h4" hint="Example" v={scene} edit={edit} on={v => put(x => void (x.scene = v))} />
      {steps.map((step, i) => {
        const name = <T hint="Step" v={step.name} edit={edit} on={v => put(x => void (x.steps[i].name = v))} />
        const text = (
          <T as="p" hint="Step text" v={step.text} edit={edit} on={v => put(x => void (x.steps[i].text = v))} />
        )
        // while the page is edited every step is open, and a click on its name types in it
        if (edit)
          return (
            <div key={i}>
              {name}
              {text}
            </div>
          )
        return (
          <details key={i} open={i === 0}>
            <summary>
              <b>{String(i + 1).padStart(2, '0')}</b>
              {name}
            </summary>
            {text}
          </details>
        )
      })}
    </div>
  )
}

/** Cards with a code, a text, points and an example. Visitors see one card at a time, the editor shows all. */
export function ModulesSection({ s, si, editor, accent }: SectionProps<SectionOf<'modules'>>) {
  const { edit, set } = editor
  const [chosen, setChosen] = useState('')
  const current = s.items.find(m => m.id === chosen) ?? s.items[0]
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
      {!edit && (
        <div className="switches" role="group" aria-label="Shipment type">
          {s.items.map(m => (
            <button type="button" key={m.id} aria-pressed={current === m} onClick={() => setChosen(m.id)}>
              {m.example?.label ?? m.name}
            </button>
          ))}
        </div>
      )}
      <div className="modules-grid">
        {(edit ? s.items : [current]).filter(Boolean).map((m, i) => {
          const card = { of: m, editor: cardEditor(editor, i) }
          const tools = { si, idx: i, count: s.items.length, color: m.color }
          return (
            <article
              key={m.id}
              className={m.example ? 'module-card' : 'module-card plain'}
              style={{ '--c': m.color } as CSSProperties}
            >
              {edit && <ItemTools edit={edit} {...tools} onRemoveLabel="Remove card" />}
              <Field as="div" className="module-code" hint="Card code" name="code" {...card} />
              <Field as="h3" className="module-name" hint="Card title" name="name" {...card} />
              <Field as="p" className="module-desc" multiline hint="Card text" name="desc" {...card} />
              <Points m={m} editor={card.editor} />
              <Example m={m} editor={card.editor} />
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
