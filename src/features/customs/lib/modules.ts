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
export type Regime = {
  egypt: boolean
  code: string | null
  side: string | null
  zone: string | null
  licence: string | null
}
export type Answer = { can_edit?: boolean; flows?: Mod[]; modules?: Mod[]; regime?: Regime | null; open?: Open }

/** What the cards show; nothing before the first answer */
export const shownOf = (a: Answer | null) => ({
  ...{ mods: a?.modules ?? null, flows: a?.flows ?? [], regime: a?.regime ?? null, canEdit: !!a?.can_edit },
})

/** The modules that are off and that this one needs before it can be switched on */
export const missingFor = (m: Mod, a: Answer | null) =>
  m.enabled
    ? []
    : [...(a?.flows ?? []), ...(a?.modules ?? [])].filter(x => m.needs?.includes(x.code) && !x.enabled).map(x => x.code)

export const choiceOf = (r: Regime) => ({ code: r.code ?? '', zone: r.zone ?? '', licence: r.licence ?? '' })
type Choice = ReturnType<typeof choiceOf>
/** Nothing to save: nothing chosen, or what is saved already */
export const sameChoice = (c: Choice, now: Regime) => !c.code || JSON.stringify(c) === JSON.stringify(choiceOf(now))
/** A company in a free or economic zone says which one */
export const inZone = (code: string, regimes: { code: string; side: string }[]) =>
  regimes.some(r => r.code === code && r.side !== 'MAINLAND')
