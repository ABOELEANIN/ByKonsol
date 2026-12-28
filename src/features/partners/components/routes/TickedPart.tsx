'use client'

import { useState, type ReactNode } from 'react'
import { useT } from '@/infra/i18n/client'
import { Btn, C } from '@/shared/ui/kit'
import { meta, Section } from '../partnersShared'
import type { PartnerModel } from '../usePartner'

/** label: already in the language of the viewer */
type Choice = { code: string; label: string; sign?: ReactNode }
type BoxProps = { choices: Choice[]; ticked: string[]; set: (codes: string[]) => void }
function Boxes({ choices, ticked, set }: BoxProps) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '6px 16px' }}>
      {choices.map(m => (
        <label key={m.code} style={{ display: 'flex', gap: 8, fontSize: 13, color: C.text, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={ticked.includes(m.code)}
            onChange={e => set(e.target.checked ? [...ticked, m.code] : ticked.filter(x => x !== m.code))}
          />
          {m.sign} <span>{m.label}</span>
        </label>
      ))}
    </div>
  )
}

type PartProps = {
  m: PartnerModel
  may: boolean
  now: string[]
  choices: Choice[]
  words: { title: string; note: string; none: string }
  save: (codes: string[]) => ReturnType<Parameters<PartnerModel['run']>[0]>
}
/** A part of the window where one or more of a list are ticked: read first, changed after Edit */
export function TickedPart({ m, may, now, choices, words, save }: PartProps) {
  const t = useT()
  const [form, setForm] = useState<string[] | null>(null)
  const names = choices.filter(x => now.includes(x.code)).map(x => x.label)
  return (
    <Section
      title={`${t(words.title)} · ${now.length}`}
      note={t(words.note)}
      right={
        may && !form ? (
          <Btn small variant="ghost" color={C.blue} onClick={() => setForm(now)}>
            {t('Edit')}
          </Btn>
        ) : undefined
      }
    >
      {form ? (
        <>
          <Boxes choices={choices} ticked={form} set={setForm} />
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <Btn small disabled={m.busy} onClick={async () => (await m.run(() => save(form))) && setForm(null)}>
              {t('Save')}
            </Btn>
            <Btn small variant="ghost" disabled={m.busy} onClick={() => setForm(null)}>
              {t('Cancel')}
            </Btn>
          </div>
        </>
      ) : (
        <div style={meta}>{names.join(', ') || t(words.none)}</div>
      )}
    </Section>
  )
}
