'use client'
// Document settings (owner 15 Dec 2026): the Logistics Manager / Logistics Director sets the header, footer,
// company stamp and watermark of the company's generated documents, with a live output preview.
// 16 Dec: per document type (invoice, packing list, bill of lading ...) own paper size, orientation and, if wanted, own design.
import Link from '@/shared/lib/nav'
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import { printHtml } from '../lib/doc-letterhead'
import { ACC, lab, card, inp, SAMPLE, PAPER_LABEL } from './DocSettingsClientParts'
import { useDocSettings } from './useDocSettings'
import DsDocPage from './DsDocPage'
import DsLetterhead from './DsLetterhead'
import DsWatermark from './DsWatermark'

type Part = { m: ReturnType<typeof useDocSettings> }
const paperName = (code: string) => PAPER_LABEL[code] || code

/** The words of the sample page, translated by the browser and read from here */
const SampleWords = ({ m: { sampleRef, tlist } }: Part) => (
  <div
    ref={sampleRef}
    aria-hidden
    style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0, pointerEvents: 'none' }}
  >
    {SAMPLE.map((t, i) => (
      <span key={i} data-k={i}>
        {t}
      </span>
    ))}
    {tlist.map(t => (
      <span key={t.key} data-t={t.key}>
        {t.label}
      </span>
    ))}
  </div>
)

const Title = () => (
  <div>
    <Link href="/settings?open=documents" style={{ fontFamily: exo, fontSize: 12, color: ACC, textDecoration: 'none' }}>
      ← ALL SETTINGS
    </Link>
    <div
      style={{
        fontFamily: "'Poppins',sans-serif",
        fontSize: 20,
        fontWeight: 600,
        color: C.text,
        letterSpacing: '0.04em',
      }}
    >
      DOCUMENT SETTINGS
    </div>
    <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
      Header, footer, organization stamp and watermark of the documents the app generates for this organization.
    </div>
    <div style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
      Set the organization default once, then give each document type its own paper size, orientation and, if needed,
      its own design.
    </div>
  </div>
)

/** The organization whose settings are shown; a choice when there are several */
function WhichOrganization({ m: { cos, co, setCo, setCur, dirty } }: Part) {
  if (!cos?.length) return null
  if (cos.length === 1) return <span style={{ fontFamily: exo, fontSize: 14, color: C.text }}>{cos[0].name}</span>
  return (
    <select
      value={co}
      onChange={e => {
        if (dirty && !window.confirm('Leave without saving?')) return
        setCur('')
        setCo(e.target.value)
      }}
      style={{ ...inp, width: 'auto' }}
    >
      {cos.map(c => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  )
}

const Buttons = ({ m: { got, html, err, canEdit, others, busy, setCopyTo, dirty, save } }: Part) => (
  <>
    <Btn
      small
      variant="ghost"
      color={C.sec}
      disabled={!got}
      onClick={() => {
        if (!printHtml(html)) err('Allow pop-ups for this site to print')
      }}
    >
      PRINT TEST PAGE
    </Btn>
    {canEdit && others.length > 0 && (
      <Btn small variant="ghost" color={ACC} disabled={busy || !got?.saved} onClick={() => setCopyTo(new Set())}>
        COPY TO OTHER ORGANIZATIONS
      </Btn>
    )}
    {canEdit && (
      <Btn small color="#22C55E" disabled={busy || !dirty} onClick={save}>
        {busy ? 'SAVING…' : 'SAVE'}
      </Btn>
    )}
  </>
)

/** What went wrong or right, that it is being read, or that there is nothing to set up */
function Said({ m: { cos, co, got, msg, ok, again } }: Part) {
  const waiting = !msg && !got && (!cos || !!co)
  return (
    <>
      {msg && (
        <div role="alert" style={{ fontFamily: exo, fontSize: 13, color: C.red }}>
          {msg}{' '}
          {!got && (
            <Btn small variant="ghost" onClick={again}>
              TRY AGAIN
            </Btn>
          )}
        </div>
      )}
      {waiting && <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>LOADING…</div>}
      {ok && <div style={{ fontFamily: exo, fontSize: 13, color: '#22C55E' }}>{ok}</div>}
      {cos && !cos.length && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
          Only the Logistics Manager of an organization can set up its document settings. A Logistics Director can do it
          while acting as that Logistics Manager.
        </div>
      )}
    </>
  )
}

function CopyTo({ m: { others, copyTo, setCopyTo, busy, copy } }: Part) {
  if (!copyTo) return null
  return (
    <div style={{ ...card, borderColor: ACC }}>
      <span style={lab}>Copy these settings to</span>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        {others.map(c => (
          <label
            key={c.id}
            style={{ display: 'flex', gap: 6, alignItems: 'center', fontFamily: exo, fontSize: 13, color: C.text }}
          >
            <input
              type="checkbox"
              checked={copyTo.has(c.id)}
              onChange={e =>
                setCopyTo(p => {
                  const n = new Set(p || [])
                  if (e.target.checked) n.add(c.id)
                  else n.delete(c.id)
                  return n
                })
              }
            />
            {c.name}
          </label>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <Btn small color={ACC} disabled={busy || !copyTo.size} onClick={copy}>
          COPY
        </Btn>
        <Btn small variant="ghost" color={C.sec} onClick={() => setCopyTo(null)}>
          CANCEL
        </Btn>
      </div>
    </div>
  )
}

function PreviewBar({ m: { cur, tlist, v, dirty, actual, setActual } }: Part) {
  const shown = cur ? tlist.find(t => t.key === cur)?.label : 'Organization default (all documents)'
  return (
    <div className="byk-wrap" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ ...lab, color: ACC, fontSize: 12 }}>OUTPUT PREVIEW</span>
      <span style={{ fontFamily: exo, fontSize: 12, color: C.sec }}>
        {shown} · {paperName(v.paper)} · {v.orient === 'landscape' ? 'Landscape' : 'Portrait'}
      </span>
      {dirty && <span style={{ fontFamily: exo, fontSize: 12, color: '#F59E0B' }}>Not saved yet</span>}
      <label
        style={{
          marginInlineStart: 'auto',
          display: 'flex',
          gap: 6,
          alignItems: 'center',
          fontFamily: exo,
          fontSize: 12,
          color: C.sec,
        }}
      >
        <input type="checkbox" checked={actual} onChange={e => setActual(e.target.checked)} />
        Actual size (100%)
      </label>
    </div>
  )
}

const Paper = ({ m: { boxRef, pw, ph, scale, v, mmW, mmH, html } }: Part) => (
  <div
    ref={boxRef}
    style={{
      width: '100%',
      maxHeight: '82vh',
      overflow: 'auto',
      background: '#525659',
      borderRadius: 6,
      padding: 16,
      boxSizing: 'border-box',
    }}
  >
    <div style={{ width: pw * scale, margin: '0 auto' }}>
      <div style={{ fontFamily: mono, fontSize: 11, color: '#E5E7EB', textAlign: 'center', marginBottom: 6 }}>
        {paperName(v.paper)} · {Math.round(mmW * 10) / 10} × {Math.round(mmH * 10) / 10} mm
      </div>
      <div
        style={{
          width: pw * scale,
          height: ph * scale,
          overflow: 'hidden',
          background: '#fff',
          boxShadow: '0 4px 18px rgba(0,0,0,.45)',
        }}
      >
        <iframe
          title="preview"
          srcDoc={html}
          sandbox="allow-same-origin"
          style={{
            width: pw,
            maxWidth: 'none', // on a phone nothing else is wider than the screen; this page is made smaller as a whole
            height: ph,
            border: 0,
            transform: `scale(${scale})`,
            transformOrigin: '0 0',
            background: '#fff',
            display: 'block',
          }}
        />
      </div>
    </div>
  </div>
)

const Preview = ({ m }: Part) => (
  <div
    style={{
      flex: '1 1 520px',
      minWidth: 320,
      position: 'sticky',
      top: 12,
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
    }}
  >
    <PreviewBar m={m} />
    <Paper m={m} />
    <div style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
      All paper sizes are shown at the same scale, so you can compare them. Tick Actual size to see the page at 100%.
    </div>
    <div style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
      PRINT TEST PAGE opens this page for printing; choose "Save as PDF" to get a PDF.
    </div>
  </div>
)

export default function DocSettingsClient() {
  const m = useDocSettings()
  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 1500 }}>
      <SampleWords m={m} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <Title />
        <div style={{ marginInlineStart: 'auto', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <WhichOrganization m={m} />
          <Buttons m={m} />
        </div>
      </div>
      <Said m={m} />
      <CopyTo m={m} />
      {m.got && (
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <fieldset
            disabled={!m.canEdit}
            style={{
              flex: '1 1 460px',
              minWidth: 320,
              border: 0,
              padding: 0,
              margin: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <DsDocPage m={m} />
            <DsLetterhead m={m} />
            <DsWatermark m={m} />
          </fieldset>
          <Preview m={m} />
        </div>
      )}
    </div>
  )
}
