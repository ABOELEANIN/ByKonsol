// Looks that several parts of the inbox share.
import { C, exo, mono } from '@/shared/ui/kit'

export const chip = (active: boolean) =>
  ({
    fontFamily: mono,
    fontSize: 12,
    letterSpacing: '0.03em',
    padding: '6px 10px',
    borderRadius: 6,
    cursor: 'pointer',
    border: `1px solid ${active ? C.blue : C.border}`,
    background: active ? 'rgba(18,154,241,0.12)' : 'transparent',
    color: active ? C.blue : C.sec,
  }) as const

export const navItem = (active: boolean, over: boolean) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  width: '100%',
  textAlign: 'start' as const,
  padding: '7px 10px',
  borderRadius: 6,
  cursor: 'pointer',
  fontFamily: exo,
  fontSize: 14,
  border: `1px ${over ? 'dashed' : 'solid'} ${over ? C.blue : 'transparent'}`,
  background: over ? 'rgba(18,154,241,0.16)' : active ? 'rgba(18,154,241,0.10)' : 'transparent',
  color: active || over ? C.blue : C.text,
  fontWeight: active ? 600 : 400,
})
export const iconBtn = {
  background: 'none',
  border: 'none',
  color: C.faint,
  cursor: 'pointer',
  fontSize: 13,
  padding: '2px 4px',
} as const
