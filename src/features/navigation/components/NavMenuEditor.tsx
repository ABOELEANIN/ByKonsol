'use client'
// MENU LAYOUT (Portal Super Admin, 18 Dec 2026): arrange the side menu for every user.
// Groups can sit inside groups. Drag a row onto a group to put it inside, onto a link to put it before that link,
// or use the arrows and the "Move to" list. Saved in public.nav_menu_nodes through fn_nav_menu_save.
import { useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { Btn, C, PageHeader, Panel, exo, useToast } from '@/shared/ui/kit'
import { useMenuEditor } from '../hooks/useMenuEditor'
import { childrenOf, moved, withGroup } from '../lib/menuDraft'
import { MenuRow } from './menuEditor/MenuRow'
import NavStartPages from './NavStartPages'

export default function NavMenuEditor() {
  const t = useT()
  const { flash, node: toast } = useToast()
  const m = useMenuEditor(flash)
  const { draft } = m
  const [drag, setDrag] = useState<string | null>(null)

  if (!draft)
    return (
      <div style={{ padding: 32, fontFamily: exo, color: C.muted }}>
        {m.failed ? (
          <>
            <span role="alert">{m.failed}</span>{' '}
            <Btn small variant="ghost" onClick={m.load}>
              {t('Try again')}
            </Btn>
          </>
        ) : (
          t('Loading…')
        )}
      </div>
    )

  return (
    <div className="byk-edge">
      {toast}
      <PageHeader
        kicker="PLATFORM"
        title="MENU LAYOUT"
        sub="ARRANGE THE SIDE MENU FOR EVERY USER. GROUPS CAN SIT INSIDE GROUPS"
      />
      <div
        style={{ fontFamily: exo, fontSize: 13, color: C.muted, margin: '0 0 12px', lineHeight: 1.6, maxWidth: 820 }}
      >
        {t(
          'Drag a row onto a group to put it inside, or onto a link to put it before that link. You can also use the arrows and the "Move to" list. Each user still sees only the links their role allows; a group with nothing to show is hidden. New pages appear in their usual group until you place them.',
        )}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        <Btn onClick={m.save} disabled={m.busy || !m.dirty}>
          {t('SAVE FOR EVERYONE')}
        </Btn>
        <Btn variant="ghost" color={C.blue} onClick={() => m.change(d => withGroup(d, null))}>
          {t('+ NEW GROUP')}
        </Btn>
        <Btn variant="ghost" color={C.muted} disabled={!m.dirty} onClick={m.undo}>
          {t('UNDO CHANGES')}
        </Btn>
        <Btn variant="ghost" color={C.red} disabled={m.busy || !m.custom} onClick={m.reset}>
          {t('BACK TO BUILT-IN MENU')}
        </Btn>
        <span style={{ fontFamily: exo, fontSize: 12, color: m.custom ? C.green : C.faint }}>
          {m.custom ? t('Your menu layout is in use.') : t('The built-in menu is in use.')}
        </span>
      </div>
      <Panel>
        <div>
          {childrenOf(draft, null).map(n => (
            <MenuRow key={n.cid} n={n} depth={0} m={m} draft={draft} drag={drag} setDrag={setDrag} />
          ))}
          <div
            onDragOver={e => {
              if (drag) e.preventDefault()
            }}
            onDrop={e => {
              e.preventDefault()
              if (drag) {
                m.change(d => moved(d, drag, null))
                setDrag(null)
              }
            }}
            style={{
              fontFamily: exo,
              fontSize: 12,
              color: C.faint,
              padding: '14px 10px',
              margin: '8px 0 4px',
              border: `1px dashed ${C.border}`,
              borderRadius: 4,
              textAlign: 'center',
            }}
          >
            {t('Drop here to move to the top level')}
          </div>
        </div>
      </Panel>
      <NavStartPages items={Array.from(m.cat.items.values())} flash={flash} />
    </div>
  )
}
