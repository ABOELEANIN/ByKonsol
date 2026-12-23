'use client'
import { chk, inp, row, Fld, Sec, Pic } from '../DocSettingsClientParts'
import type { DsModel } from '../useDocSettings'

/** Logos, names and contact lines at the top of a document. */
export function HeaderPart({ m }: { m: DsModel }) {
  const { v, canEdit, own, set, sameBox, err } = m
  return (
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
        <label style={{ ...chk, paddingBottom: 8 }}>
          <input type="checkbox" checked={!!v.header.line} onChange={e => set('header', { line: e.target.checked })} />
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
  )
}
