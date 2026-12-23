'use client'
import { C, exo } from '@/shared/ui/kit'
import { inp, row, Fld, Sec, Pic } from '../DocSettingsClientParts'
import type { DsModel } from '../useDocSettings'
import { Signature } from './Signature'

/** The stamp of the organization and the signature under it. */
export function StampPart({ m }: { m: DsModel }) {
  const { v, canEdit, own, set, sameBox, err } = m
  return (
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
      <Signature m={m} />
      {!v.stamp.image && (
        <div style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
          Upload a picture of the stamp (a PNG with a clear background looks best).
        </div>
      )}
    </Sec>
  )
}
