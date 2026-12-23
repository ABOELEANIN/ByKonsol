'use client'
import { chk, inp, row, Fld, Sec, Pic } from '../DocSettingsClientParts'
import type { DsModel } from '../useDocSettings'

/** The three texts and the logo at the bottom of a document. */
export function FooterPart({ m }: { m: DsModel }) {
  const { v, canEdit, own, set, sameBox, err } = m
  return (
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
        <label style={{ ...chk, paddingBottom: 8 }}>
          <input type="checkbox" checked={!!v.footer.line} onChange={e => set('footer', { line: e.target.checked })} />
          Line above the footer
        </label>
      </div>
    </Sec>
  )
}
