// The modules of an organization as public.fn_modules_get gives them (docs/adr/0082).
export type Level = 'CORE' | 'CONDITIONAL' | 'OUTSIDE'
export type Mod = {
  code: string
  name: string
  enabled: boolean
  base?: boolean
  group?: number | null
  /** The modules it cannot work without */
  needs?: string[]
  /** How well it fits the company: advice only */
  level?: Level | null
}
export type Open = { code: string; work: { kind: string; n: number; refs: string }[] }
export type Answer = {
  can_edit?: boolean
  flows?: Mod[]
  modules?: Mod[]
  open?: Open
  regime?: { side?: string | null } | null
}

/** What the cards show; nothing before the first answer */
export const shownOf = (a: Answer | null) => ({
  ...{ mods: a?.modules ?? null, flows: a?.flows ?? [], canEdit: !!a?.can_edit },
  /** The own organization is in a zone: its goods cross the customs border, so they are FIN and FOU (docs/adr/0084) */
  zoned: !!a?.regime?.side && a.regime.side !== 'MAINLAND',
})

/** The modules that are off and that this one needs before it can be switched on */
export const missingFor = (m: Mod, a: Answer | null) =>
  m.enabled
    ? []
    : [...(a?.flows ?? []), ...(a?.modules ?? [])].filter(x => m.needs?.includes(x.code) && !x.enabled).map(x => x.code)
