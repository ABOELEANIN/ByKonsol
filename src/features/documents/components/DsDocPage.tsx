'use client'
import type { DsModel } from './useDocSettings'
import { Btn, C, exo } from '@/shared/ui/kit'
import { PAPERS, type Paper, type Orient } from '../lib/doc-letterhead'
import { ACC, inp, chk, row, Fld, Sec, PAPER_LABEL } from './DocSettingsClientParts'

export default function DsDocPage({ m }: { m: DsModel }) {
  const {
    cur,
    setCur,
    tEdit,
    setTEdit,
    tlist,
    tcfg,
    v,
    canEdit,
    setType,
    resetType,
    setTop,
    applyTEdit,
    removeType,
    trType,
    lang,
  } = m
  return (
    <>
      {!canEdit && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
          You can see these settings but not change them.
        </div>
      )}
      <Sec title="DOCUMENT TYPE">
        <Fld label="Settings for">
          <select style={inp} value={cur} onChange={e => setCur(e.target.value)}>
            <option value="">Organization default (all documents)</option>
            {tlist.map(t => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </Fld>
        {canEdit && !tEdit && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Btn small variant="ghost" color={ACC} onClick={() => setTEdit({ mode: 'add', text: '' })}>
              + ADD DOCUMENT TYPE
            </Btn>
            {cur && (
              <Btn
                small
                variant="ghost"
                color={C.sec}
                onClick={() => setTEdit({ mode: 'rename', text: tlist.find(t => t.key === cur)?.label || '' })}
              >
                RENAME
              </Btn>
            )}
            {cur && (
              <Btn small variant="ghost" color={C.red} onClick={removeType}>
                REMOVE
              </Btn>
            )}
          </div>
        )}
        {tEdit && (
          <div style={row}>
            <Fld label={tEdit.mode === 'add' ? 'Name of the new document type' : 'New name'}>
              <input
                autoFocus
                style={inp}
                value={tEdit.text}
                maxLength={80}
                onChange={e => setTEdit({ ...tEdit, text: e.target.value })}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    applyTEdit()
                  }
                  if (e.key === 'Escape') setTEdit(null)
                }}
              />
            </Fld>
            <Btn small color={ACC} disabled={!tEdit.text.trim()} onClick={applyTEdit}>
              {tEdit.mode === 'add' ? 'ADD' : 'RENAME'}
            </Btn>
            <Btn small variant="ghost" color={C.sec} onClick={() => setTEdit(null)}>
              CANCEL
            </Btn>
          </div>
        )}
      </Sec>
      <Sec title={cur ? 'PAGE OF THIS DOCUMENT TYPE' : 'PAGE'}>
        {cur ? (
          <>
            <div style={row}>
              <Fld label="Paper size" w={190}>
                <select
                  style={inp}
                  value={tcfg?.paper || ''}
                  onChange={e => setType({ paper: e.target.value as Paper | '' })}
                >
                  <option value="">Same as organization default</option>
                  {PAPERS.map(p => (
                    <option key={p} value={p}>
                      {PAPER_LABEL[p]}
                    </option>
                  ))}
                </select>
              </Fld>
              <Fld label="Orientation" w={190}>
                <select
                  style={inp}
                  value={tcfg?.orient || ''}
                  onChange={e => setType({ orient: e.target.value as Orient | '' })}
                >
                  <option value="">Same as organization default</option>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </Fld>
            </div>
            <Fld label="Document title (leave empty for the standard name)">
              <input
                style={inp}
                value={tcfg?.title || ''}
                onChange={e => setType({ title: e.target.value })}
                placeholder={trType(cur).toLocaleUpperCase(lang)}
              />
            </Fld>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
                Text direction, main color, page numbers and print date come from the organization default.
              </span>
              {tcfg && (
                <span style={{ marginInlineStart: 'auto' }}>
                  <Btn small variant="ghost" color={C.red} onClick={resetType}>
                    RESET TO ORGANIZATION DEFAULT
                  </Btn>
                </span>
              )}
            </div>
          </>
        ) : (
          <div style={row}>
            <Fld label="Paper size" w={120}>
              <select style={inp} value={v.paper} onChange={e => setTop({ paper: e.target.value as Paper })}>
                {PAPERS.map(p => (
                  <option key={p} value={p}>
                    {PAPER_LABEL[p]}
                  </option>
                ))}
              </select>
            </Fld>
            <Fld label="Orientation" w={140}>
              <select style={inp} value={v.orient} onChange={e => setTop({ orient: e.target.value as Orient })}>
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </Fld>
            <Fld label="Text direction" w={170}>
              <select style={inp} value={v.dir} onChange={e => setTop({ dir: e.target.value as 'ltr' | 'rtl' })}>
                <option value="ltr">Left to right</option>
                <option value="rtl">Right to left</option>
              </select>
            </Fld>
            <Fld label="Main color" w={120}>
              <input
                type="color"
                style={{ ...inp, padding: 2, height: 32 }}
                value={v.accent}
                onChange={e => setTop({ accent: e.target.value })}
              />
            </Fld>
          </div>
        )}
        {!cur && (
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <label style={chk}>
              <input
                type="checkbox"
                checked={v.pageNo !== false}
                onChange={e => setTop({ pageNo: e.target.checked })}
              />
              Page numbers at the bottom (Page 1 of 3)
            </label>
            <label style={chk}>
              <input type="checkbox" checked={!!v.printDate} onChange={e => setTop({ printDate: e.target.checked })} />
              Print date and time with time zone, bottom right
            </label>
            <label style={chk}>
              <input
                type="checkbox"
                checked={v.printedBy !== false}
                onChange={e => setTop({ printedBy: e.target.checked })}
              />
              Name of the person who printed, bottom left
            </label>
          </div>
        )}
      </Sec>
    </>
  )
}
