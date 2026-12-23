import type { W3Port } from './w3-types'

const PORT_KINDS = [
  { kind: 'S', color: '#1D4ED8', name: 'Sea port' },
  { kind: 'A', color: '#16A34A', name: 'Airport' },
  { kind: 'D', color: '#FFFFFF', name: 'Dry port' },
  { kind: 'W', color: '#0891B2', name: 'Inland waterway' },
  { kind: 'B', color: '#B91C1C', name: 'Border crossing' },
  { kind: 'M', color: '#7C3AED', name: 'Multimodal terminal' },
]

/** The kinds of ports a country has */
export const kindsOf = (ports: W3Port[]) => PORT_KINDS.filter(k => ports.some(p => p.kind === k.kind))

/** Name and colour of one kind; white is not readable as a text */
export function kindOf(kind: string) {
  const k = PORT_KINDS.find(x => x.kind === kind) || PORT_KINDS[PORT_KINDS.length - 1]
  return { name: k.name, color: k.color === '#FFFFFF' ? '#64748B' : k.color }
}

/** The kinds that are shown after one was switched; null when all are */
export function switched(all: string[], shown: string[] | null, kind: string): string[] | null {
  const on = shown ? all.filter(k => shown.includes(k)) : all
  const next = on.includes(kind) ? on.filter(k => k !== kind) : [...on, kind]
  return next.length === all.length ? null : next
}
