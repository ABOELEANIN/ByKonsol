'use client'
import type { DsModel } from './useDocSettings'
import { C, mono } from '@/shared/ui/kit'
import { inp, row, Fld, Num, Sec, Pic } from './DocSettingsClientParts'

export default function DsWatermark({ m }: { m: DsModel }) {
  const { got, v, canEdit, own, set, sameBox, err } = m
  if (!got) return null
  return (
    <>
      <Sec title="WATERMARK" same={sameBox('watermark')} locked={!own('watermark')}>
        <div style={row}>
          <Fld label="Watermark" w={150}>
            <select style={inp} value={v.watermark.kind} onChange={e => set('watermark', { kind: e.target.value })}>
              <option value="none">None</option>
              <option value="text">Text</option>
              <option value="image">Picture</option>
            </select>
          </Fld>
          {v.watermark.kind === 'text' && (
            <Fld label="Text">
              <input
                style={inp}
                value={v.watermark.text || ''}
                onChange={e => set('watermark', { text: e.target.value })}
              />
            </Fld>
          )}
          {v.watermark.kind === 'text' && (
            <Fld label="Color" w={90}>
              <input
                type="color"
                style={{ ...inp, padding: 2, height: 32 }}
                value={v.watermark.color || '#000000'}
                onChange={e => set('watermark', { color: e.target.value })}
              />
            </Fld>
          )}
          {v.watermark.kind === 'image' && (
            <Pic
              label="Watermark picture"
              value={v.watermark.image}
              onChange={x => set('watermark', { image: x })}
              onError={err}
              disabled={!canEdit}
            />
          )}
        </div>
        {v.watermark.kind !== 'none' && (
          <div style={row}>
            <Fld label="Size" w={100}>
              <Num min={16} max={200} value={v.watermark.size ?? 72} onChange={size => set('watermark', { size })} />
            </Fld>
            <Fld label="Angle (degrees)" w={120}>
              <Num min={-90} max={90} value={v.watermark.angle ?? 35} onChange={angle => set('watermark', { angle })} />
            </Fld>
            <Fld label="Strength" w={150}>
              <input
                type="range"
                min={2}
                max={60}
                value={Math.round((v.watermark.opacity ?? 0.08) * 100)}
                onChange={e => set('watermark', { opacity: Number(e.target.value) / 100 })}
              />
            </Fld>
          </div>
        )}
      </Sec>
      {got.updated_at && (
        <div style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>
          {'Last saved'}: {new Date(got.updated_at).toLocaleString()}
        </div>
      )}
    </>
  )
}
