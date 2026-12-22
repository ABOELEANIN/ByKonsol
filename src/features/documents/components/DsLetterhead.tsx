'use client'
import type { DsModel } from './useDocSettings'
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import { SIG_FONTS, sigFont, sigFontCss } from '../lib/doc-letterhead'
import { ACC, inp, row, Fld, Sec, Pic } from './DocSettingsClientParts'

export default function DsLetterhead({ m }: { m: DsModel }) {
  const { allFonts, setAllFonts, v, canEdit, own, set, sameBox, err } = m
  return (
    <>
      <Sec
        title="HEADER"
        on={v.header.show !== false}
        setOn={b => set('header', { show: b })}
        same={sameBox('header')}
        locked={!own('header')}
      >
        <div style={row}>
          <Pic
            label="Logo"
            value={v.header.logo}
            onChange={x => set('header', { logo: x })}
            onError={err}
            disabled={!canEdit}
          />
          <Pic
            label="Second logo"
            value={v.header.logo2}
            onChange={x => set('header', { logo2: x })}
            onError={err}
            disabled={!canEdit}
          />
        </div>
        <div style={row}>
          <Fld label="Layout" w={200}>
            <select style={inp} value={v.header.layout} onChange={e => set('header', { layout: e.target.value })}>
              <option value="split">Logo left, details right</option>
              <option value="left">Everything on the left</option>
              <option value="center">Centered</option>
              <option value="right">Everything on the right</option>
            </select>
          </Fld>
          <Fld label="Logo height (mm)" w={130}>
            <input
              type="number"
              min={8}
              max={40}
              style={inp}
              value={v.header.logoH ?? 18}
              onChange={e => set('header', { logoH: Number(e.target.value) })}
            />
          </Fld>
          <label
            style={{
              display: 'flex',
              gap: 6,
              alignItems: 'center',
              fontFamily: exo,
              fontSize: 12,
              color: C.sec,
              paddingBottom: 8,
            }}
          >
            <input
              type="checkbox"
              checked={!!v.header.line}
              onChange={e => set('header', { line: e.target.checked })}
            />
            Line under the header
          </label>
        </div>
        <div style={row}>
          <Fld label="Organization name">
            <input style={inp} value={v.header.name || ''} onChange={e => set('header', { name: e.target.value })} />
          </Fld>
          <Fld label="Second name (other language)">
            <input style={inp} value={v.header.name2 || ''} onChange={e => set('header', { name2: e.target.value })} />
          </Fld>
        </div>
        <Fld label="Address and contact lines (one per line)">
          <textarea
            rows={4}
            style={{ ...inp, resize: 'vertical' }}
            value={v.header.lines || ''}
            onChange={e => set('header', { lines: e.target.value })}
            placeholder={'12 Port Road, Port Said, Egypt\n+20 66 000 0000 · info@company.com'}
          />
        </Fld>
      </Sec>
      <Sec
        title="FOOTER"
        on={v.footer.show !== false}
        setOn={b => set('footer', { show: b })}
        same={sameBox('footer')}
        locked={!own('footer')}
      >
        <div style={row}>
          <Fld label="Left">
            <textarea
              rows={3}
              style={{ ...inp, resize: 'vertical' }}
              value={v.footer.left || ''}
              onChange={e => set('footer', { left: e.target.value })}
            />
          </Fld>
          <Fld label="Center">
            <textarea
              rows={3}
              style={{ ...inp, resize: 'vertical' }}
              value={v.footer.center || ''}
              onChange={e => set('footer', { center: e.target.value })}
            />
          </Fld>
          <Fld label="Right">
            <textarea
              rows={3}
              style={{ ...inp, resize: 'vertical' }}
              value={v.footer.right || ''}
              onChange={e => set('footer', { right: e.target.value })}
            />
          </Fld>
        </div>
        <div style={row}>
          <Pic
            label="Footer logo"
            value={v.footer.logo}
            onChange={x => set('footer', { logo: x })}
            onError={err}
            disabled={!canEdit}
          />
          <label
            style={{
              display: 'flex',
              gap: 6,
              alignItems: 'center',
              fontFamily: exo,
              fontSize: 12,
              color: C.sec,
              paddingBottom: 8,
            }}
          >
            <input
              type="checkbox"
              checked={!!v.footer.line}
              onChange={e => set('footer', { line: e.target.checked })}
            />
            Line above the footer
          </label>
        </div>
      </Sec>
      <Sec
        title="ORGANIZATION STAMP"
        on={!!v.stamp.show}
        setOn={b => set('stamp', { show: b })}
        same={sameBox('stamp')}
        locked={!own('stamp')}
      >
        <div style={row}>
          <Pic
            label="Stamp picture"
            value={v.stamp.image}
            onChange={x => set('stamp', { image: x })}
            onError={err}
            disabled={!canEdit}
          />
          <Fld label="Where" w={190}>
            <select style={inp} value={v.stamp.where} onChange={e => set('stamp', { where: e.target.value })}>
              <option value="end">At the end of the document</option>
              <option value="every">On every page</option>
            </select>
          </Fld>
          <Fld label="Position" w={120}>
            <select style={inp} value={v.stamp.pos} onChange={e => set('stamp', { pos: e.target.value })}>
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </select>
          </Fld>
        </div>
        <div style={row}>
          <Fld label="Size (mm)" w={100}>
            <input
              type="number"
              min={15}
              max={90}
              style={inp}
              value={v.stamp.size ?? 38}
              onChange={e => set('stamp', { size: Number(e.target.value) })}
            />
          </Fld>
          <Fld label="Turn (degrees)" w={110}>
            <input
              type="number"
              min={-45}
              max={45}
              style={inp}
              value={v.stamp.rotate ?? -8}
              onChange={e => set('stamp', { rotate: Number(e.target.value) })}
            />
          </Fld>
          <Fld label="Stamp strength" w={150}>
            <input
              type="range"
              min={10}
              max={100}
              value={Math.round((v.stamp.opacity ?? 0.9) * 100)}
              onChange={e => set('stamp', { opacity: Number(e.target.value) / 100 })}
            />
          </Fld>
        </div>
        <div style={row}>
          <Fld label="Text under the stamp (signature)">
            <input
              style={inp}
              value={v.stamp.caption || ''}
              onChange={e => set('stamp', { caption: e.target.value })}
              placeholder="Authorized signature"
            />
          </Fld>
          <Fld label="Signature font" w={210}>
            <select style={inp} value={sigFont(v.stamp.font)} onChange={e => set('stamp', { font: e.target.value })}>
              {SIG_FONTS.map(f => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </Fld>
          <Fld label="Signature strength" w={150}>
            <input
              type="range"
              min={10}
              max={100}
              value={Math.round((v.stamp.sigOpacity ?? 1) * 100)}
              onChange={e => set('stamp', { sigOpacity: Number(e.target.value) / 100 })}
            />
          </Fld>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div
            style={{
              flex: '1 1 220px',
              minHeight: 44,
              background: '#fff',
              border: `1px solid ${C.border}`,
              borderRadius: 6,
              padding: '4px 12px',
              display: 'flex',
              alignItems: 'center',
              fontFamily: sigFontCss(v.stamp.font),
              fontSize: 26,
              color: '#1b2a4a',
              opacity: v.stamp.sigOpacity ?? 1,
              overflow: 'hidden',
              whiteSpace: 'nowrap',
            }}
          >
            {v.stamp.caption || 'Authorized signature'}
          </div>
          <Btn small variant="ghost" color={ACC} onClick={() => setAllFonts(x => !x)}>
            {allFonts ? 'HIDE FONTS' : 'SEE ALL FONTS'}
          </Btn>
        </div>
        {allFonts && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 6 }}>
            {SIG_FONTS.map(f => {
              const on = sigFont(v.stamp.font) === f
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => set('stamp', { font: f })}
                  style={{
                    textAlign: 'start',
                    cursor: 'pointer',
                    background: '#fff',
                    border: `${on ? 2 : 1}px solid ${on ? ACC : C.border}`,
                    borderRadius: 6,
                    padding: '4px 8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 0,
                    overflow: 'hidden',
                  }}
                >
                  <span
                    style={{
                      fontFamily: sigFontCss(f),
                      fontSize: 22,
                      color: '#1b2a4a',
                      whiteSpace: 'nowrap',
                      lineHeight: 1.3,
                    }}
                  >
                    {v.stamp.caption || 'Authorized signature'}
                  </span>
                  <span style={{ fontFamily: mono, fontSize: 10, color: '#666' }}>{f}</span>
                </button>
              )
            })}
          </div>
        )}
        {!v.stamp.image && (
          <div style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
            Upload a picture of the stamp (a PNG with a clear background looks best).
          </div>
        )}
      </Sec>
    </>
  )
}
