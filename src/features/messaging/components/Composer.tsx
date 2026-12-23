'use client'
import { Btn, C, Drawer, exo } from '@/shared/ui/kit'
import { useComposer, type ComposerProps } from '../hooks/useComposer'
import { TITLES } from '../lib/compose'
import { AddressRows } from './compose/AddressRows'
import { COMPOSE_CSS } from './compose/composeCss'
import { EditorTools } from './compose/EditorTools'
import { FileList } from './compose/FileList'
import { MessageBox } from './compose/MessageBox'

/** Writes an e-mail from one mailbox: a new one, an answer, or a forwarded one. */
export default function Composer(props: ComposerProps) {
  const m = useComposer(props)
  const { mailbox } = m
  return (
    <Drawer
      open
      onClose={m.discard}
      kicker={`SENDING FROM ${mailbox.label.toUpperCase()}`}
      title={TITLES[m.mode]}
      width={720}
      footer={
        <>
          <Btn variant="ghost" onClick={m.discard} disabled={m.sending}>
            DISCARD
          </Btn>
          <Btn onClick={m.send} disabled={!m.canSend}>
            {m.sending ? 'SENDING…' : 'SEND'}
          </Btn>
        </>
      }
    >
      <div
        style={{
          fontFamily: exo,
          fontSize: 13,
          color: C.sec,
          background: C.bg,
          border: `1px solid ${C.border}`,
          borderRadius: 6,
          padding: '6px 10px',
        }}
      >
        From: <b style={{ color: C.text }}>{mailbox.email}</b>
      </div>
      <AddressRows m={m} />
      {m.editor && <EditorTools editor={m.editor} />}
      <MessageBox m={m} />
      <FileList m={m} />
      {m.problems.map(p => (
        <div key={p} role="alert" style={{ fontFamily: exo, fontSize: 13, color: C.red }}>
          {p}
        </div>
      ))}
      <style>{COMPOSE_CSS}</style>
    </Drawer>
  )
}
