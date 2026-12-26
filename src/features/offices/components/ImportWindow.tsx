import { useRef } from 'react'
import { Fields } from '@/features/customs/fields'
import { saveBlob } from '@/shared/lib/download'
import { buildForm } from '@/shared/lib/sheetForm'
import { Btn, C } from '@/shared/ui/kit'
import { Hint, RecordWindow, Value, Word } from '@/shared/ui/register'
import type { Offices, Picked } from '../hooks/useOffices'
import { COLS, missing, SOURCE } from '../lib/offices'

const red = { color: C.red, fontSize: 13 }

/** What the chosen file holds, and every row that cannot be read */
function File({ f }: { f: Picked }) {
  const wrong = f.rows.filter(r => r.wrong.length)
  return (
    <div role="status" style={{ fontSize: 13, color: C.sec, display: 'grid', gap: 4 }}>
      <Value>{f.name}</Value>
      {f.failed && <div style={red}>This file cannot be read. Use the form, saved as .xlsx or .csv.</div>}
      {f.missing.length > 0 && (
        <div style={red}>
          <Word>These columns are not in the file:</Word> {f.missing.join(', ')}
        </div>
      )}
      {f.rows.length > 0 && (
        <div>
          <Word>Rows in the file:</Word> <Value>{f.rows.length}</Value>
        </div>
      )}
      {wrong.slice(0, 50).map(r => (
        <div key={r.row} style={red}>
          <Word>Row</Word> <Value>{r.row}</Value>:{' '}
          {r.wrong.map(w => (
            <span key={w.label}>
              <span>{w.label}</span> <Value>{`"${w.value}"`}</Value> <Word>does not fit</Word>{' '}
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}

/** Brings a published list in: who published it and when, and its rows from a filled form */
export function ImportWindow({ m }: { m: Offices }) {
  const pick = useRef<HTMLInputElement>(null)
  const { row, change, close } = m.form
  if (!row) return null
  const f = m.picked
  const ready = !!f && f.rows.length > 0 && f.rows.every(r => !r.wrong.length)
  const wait = missing(row) || (ready ? '' : 'Choose the filled form')
  return (
    <RecordWindow
      {...{ kicker: 'CUSTOMS OFFICES', title: 'BRING A LIST IN', busy: m.busy, close }}
      save={wait ? undefined : () => void m.save(row)}
    >
      <Fields specs={SOURCE} values={row} set={part => change(x => ({ ...x, ...part }))} />
      <Hint>
        Fill in only what the published list says. A place with an empty answer stays as it is: nobody has said it. The
        list counts after a portal admin has approved it.
      </Hint>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0' }}>
        <Btn
          variant="ghost"
          onClick={async () => saveBlob(await buildForm('Customs offices', COLS), 'Customs_Offices_Form.xlsx')}
        >
          DOWNLOAD FORM
        </Btn>
        <Btn variant="ghost" onClick={() => pick.current?.click()}>
          CHOOSE FILE
        </Btn>
        <input
          ref={pick}
          type="file"
          hidden
          aria-label="Filled form"
          accept=".xlsx,.xlsm,.csv"
          onChange={e => {
            const file = e.target.files?.[0]
            e.target.value = '' // the same file can be chosen again after it was corrected
            if (file) void m.read(file)
          }}
        />
      </div>
      {f && <File f={f} />}
      {wait && <div style={{ color: C.amber, fontSize: 13, marginTop: 8 }}>{wait}</div>}
    </RecordWindow>
  )
}
