'use client'
import { useState } from 'react'
import { Btn, C, mono } from '@/shared/ui/kit'
import { SIG_FONTS, sigFont, sigFontCss } from '../../lib/doc-letterhead'
import { ACC, inp, row, Fld } from '../DocSettingsClientParts'
import type { DsModel } from '../useDocSettings'

function FontChoice({ m }: { m: DsModel }) {
  const { v, set } = m
  return (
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
  )
}

/** The text under the stamp in the font of a signature. */
export function Signature({ m }: { m: DsModel }) {
  const { v, set } = m
  const [allFonts, setAllFonts] = useState(false)
  return (
    <>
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
      {allFonts && <FontChoice m={m} />}
    </>
  )
}
