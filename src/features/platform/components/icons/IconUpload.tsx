'use client'
import { useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { Btn, C, Field, Input, errMsg, exo } from '@/shared/ui/kit'
import { iconPicture } from '../../lib/iconPicture'

type Theme = 'dark' | 'light'

function PictureBox({
  theme,
  only,
  picture,
  onPick,
}: {
  theme: Theme
  only?: boolean
  picture: string | null
  onPick: (file: File) => void
}) {
  const t = useT()
  return (
    <label style={{ flex: '1 1 200px', fontFamily: exo, fontSize: 12, color: C.sec, cursor: 'pointer' }}>
      {only ? t('Picture') : theme === 'dark' ? t('Picture for the dark screen') : t('Picture for the light screen')}
      <span
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: 120,
          margin: '6px 0',
          borderRadius: 8,
          border: `1px dashed ${C.line}`,
          background: theme === 'dark' ? '#0B1120' : '#F8FAFC',
        }}
      >
        {picture && <img src={picture} alt="" width={88} height={88} />}
      </span>
      <input
        type="file"
        accept="image/png,image/webp,image/svg+xml,image/jpeg"
        style={{ maxWidth: '100%', fontSize: 12 }}
        onChange={e => {
          const file = e.target.files?.[0]
          if (file) onPick(file)
        }}
      />
    </label>
  )
}

/** Window with the details of one icon: dark picture, light picture and a note. */
export function IconUpload({
  name,
  note: noteBefore,
  graphic,
  busy,
  onSave,
  onClose,
}: {
  name: string
  note: string
  /** A picture of My MAP: one picture for both screens */
  graphic?: boolean
  busy: boolean
  onSave: (icon: { name: string; dark: string; light: string | null; note: string }) => void
  onClose: () => void
}) {
  const t = useT()
  const [picture, setPicture] = useState<Record<Theme, string | null>>({ dark: null, light: null })
  const [note, setNote] = useState(noteBefore)
  const [failed, setFailed] = useState('')
  const pick = (theme: Theme) => async (file: File) => {
    try {
      const made = await iconPicture(file)
      setPicture(p => ({ ...p, [theme]: made }))
      setFailed('')
    } catch (e) {
      setFailed(t(errMsg(e)))
    }
  }
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="icon-upload-title"
      onKeyDown={e => e.key === 'Escape' && onClose()}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        background: 'rgba(2,6,23,.6)',
      }}
    >
      <div
        style={{
          width: 'min(560px, 100%)',
          maxHeight: '100%',
          overflowY: 'auto',
          display: 'grid',
          gap: 14,
          padding: 20,
          borderRadius: 12,
          border: `1px solid ${C.border}`,
          background: C.surface,
        }}
      >
        <h2 id="icon-upload-title" style={{ margin: 0, fontFamily: exo, fontSize: 16, color: C.text }}>
          {graphic ? t('UPLOAD PICTURE') : t('UPLOAD ICON')} · <span translate="no">{name}</span>
        </h2>
        <div style={{ fontFamily: exo, fontSize: 13, color: C.muted, lineHeight: 1.6 }}>
          {graphic
            ? t(
                'Use a square picture with a clear background, 192 pixels or larger (PNG, WebP or SVG). Ships, planes and trucks are seen from above, with the front up.',
              )
            : t(
                'Use a square picture with a clear background, 192 pixels or larger (PNG, WebP or SVG). Without a light picture, the dark one shows on both.',
              )}
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <PictureBox theme="dark" only={graphic} picture={picture.dark} onPick={pick('dark')} />
          {!graphic && <PictureBox theme="light" picture={picture.light} onPick={pick('light')} />}
        </div>
        <Field label="Note">
          <Input autoFocus value={note} maxLength={300} onChange={e => setNote(e.target.value)} />
        </Field>
        {failed && (
          <div role="alert" style={{ fontFamily: exo, fontSize: 13, color: C.red }}>
            {failed}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Btn variant="ghost" color={C.muted} onClick={onClose}>
            {t('CANCEL')}
          </Btn>
          <Btn
            disabled={busy || !picture.dark}
            onClick={() => onSave({ name, dark: picture.dark!, light: picture.light, note })}
          >
            {t('SAVE FOR EVERYONE')}
          </Btn>
        </div>
      </div>
    </div>
  )
}
