import { todayIso } from '@/shared/lib/format'

/* ---------------- Calculated fields: a small, safe formula language ----------------
   [field_key] refers to another field · numbers, "text" · + - * / % ^ · & joins text
   comparisons = <> < > <= >= · IF(cond, a, b) · ROUND(x, n) · MIN · MAX · ABS · SUM
   DAYS(later, earlier) = days between two dates · TODAY() */
type Tok = { t: 'num' | 'str' | 'ref' | 'id' | 'op' | '(' | ')' | ','; v: string }
/** What a formula is made of, tried in this order; spaces are passed over. */
const PARTS: { t: Tok['t'] | null; re: RegExp }[] = [
  { t: null, re: /\s+/y },
  { t: 'ref', re: /\[([^\]]*)\]/y },
  { t: 'str', re: /"([^"]*)"/y },
  { t: 'num', re: /[0-9.]+/y },
  { t: 'id', re: /[A-Za-z_][A-Za-z0-9_]*/y },
  { t: 'op', re: /<=|>=|<>|[-+*/%^&=<>]/y },
  { t: '(', re: /\(/y },
  { t: ')', re: /\)/y },
  { t: ',', re: /,/y },
]
const KEPT: Partial<Record<Tok['t'], (whole: string, inside: string) => string>> = {
  ref: (_, inside) => inside.trim(),
  str: (_, inside) => inside,
  id: whole => whole.toUpperCase(),
}
/** The part that starts at `at`. */
function partAt(s: string, at: number) {
  for (const { t, re } of PARTS) {
    re.lastIndex = at
    const m = re.exec(s)
    if (m) return { t, whole: m[0], inside: m[1] ?? '' }
  }
  if (s[at] === '[') throw new Error('Missing ]')
  throw new Error(s[at] === '"' ? 'Missing "' : `Unexpected "${s[at]}"`)
}
function tokenize(s: string): Tok[] {
  const out: Tok[] = []
  for (let i = 0; i < s.length;) {
    const { t, whole, inside } = partAt(s, i)
    if (t) out.push({ t, v: KEPT[t]?.(whole, inside) ?? whole })
    i += whole.length
  }
  return out
}
const PREC: Record<string, number> = {
  '=': 1,
  '<>': 1,
  '<': 1,
  '>': 1,
  '<=': 1,
  '>=': 1,
  '&': 2,
  '+': 3,
  '-': 3,
  '*': 4,
  '/': 4,
  '%': 4,
  '^': 5,
}
export type Get = (key: string) => unknown
function toNum(v: unknown) {
  if (v === '' || v === null || v === undefined) return 0
  const n = Number(v)
  return isNaN(n) ? 0 : n
}
function toDate(v: unknown) {
  const d = new Date(v as string | number | Date)
  return isNaN(d.getTime()) ? null : d
}
const FUNCTIONS: Record<string, (args: unknown[]) => unknown> = {
  IF: ([yes, then, otherwise]) => (yes ? then : otherwise),
  ROUND: ([x, places]) => {
    const f = Math.pow(10, toNum(places))
    return Math.round(toNum(x) * f) / f
  },
  MIN: args => Math.min(...args.map(toNum)),
  MAX: args => Math.max(...args.map(toNum)),
  SUM: args => args.reduce((s: number, a) => s + toNum(a), 0),
  ABS: ([x]) => Math.abs(toNum(x)),
  TODAY: () => todayIso(),
  DAYS: ([later, earlier]) => {
    const a = toDate(later),
      b = toDate(earlier)
    return a && b ? Math.round((a.getTime() - b.getTime()) / 86400000) : ''
  },
}
const OPERATORS: Record<string, (l: unknown, r: unknown) => unknown> = {
  '+': (l, r) => toNum(l) + toNum(r),
  '-': (l, r) => toNum(l) - toNum(r),
  '*': (l, r) => toNum(l) * toNum(r),
  '/': (l, r) => (toNum(r) === 0 ? '' : toNum(l) / toNum(r)),
  '%': (l, r) => (toNum(r) === 0 ? '' : toNum(l) % toNum(r)),
  '^': (l, r) => Math.pow(toNum(l), toNum(r)),
  '&': (l, r) => `${l ?? ''}${r ?? ''}`,
  '=': (l, r) => String(l) === String(r),
  '<>': (l, r) => String(l) !== String(r),
  '<': (l, r) => toNum(l) < toNum(r),
  '>': (l, r) => toNum(l) > toNum(r),
  '<=': (l, r) => toNum(l) <= toNum(r),
  '>=': (l, r) => toNum(l) >= toNum(r),
}
const WORDS = new Map<string, boolean>([
  ['TRUE', true],
  ['FALSE', false],
])

export function evalFormula(expr: string, get: Get): unknown {
  const toks = tokenize(expr)
  let p = 0
  const next = (t: Tok['t']) => toks[p]?.t === t
  function close() {
    if (toks[p++]?.t !== ')') throw new Error('Missing )')
  }
  /** What stands between the brackets of a function. */
  function given() {
    const args: unknown[] = []
    if (!next(')')) {
      do {
        args.push(calc(0))
      } while (next(',') && ++p)
    }
    close()
    return args
  }
  function named(name: string) {
    if (WORDS.has(name)) return WORDS.get(name)
    if (!next('(')) throw new Error(`Unknown name ${name} — put field keys in [brackets]`)
    p++
    const args = given()
    if (!Object.hasOwn(FUNCTIONS, name)) throw new Error(`Unknown function ${name}`)
    return FUNCTIONS[name](args)
  }
  function inside() {
    const v = calc(0)
    close()
    return v
  }
  const VALUES: Partial<Record<Tok['t'], (v: string) => unknown>> = {
    num: Number,
    str: v => v,
    ref: get,
    '(': inside,
    id: named,
  }
  function primary(): unknown {
    const t = toks[p++]
    if (!t) throw new Error('Formula ends too early')
    if (t.t === 'op' && t.v === '-') return -toNum(primary())
    const value = VALUES[t.t]
    if (!value) throw new Error(`Unexpected ${t.v}`)
    return value(t.v)
  }
  function calc(min: number): unknown {
    let l = primary()
    while (next('op') && PREC[toks[p].v] >= min) {
      const op = toks[p++].v
      l = OPERATORS[op](l, calc(PREC[op] + (op === '^' ? 0 : 1)))
    }
    return l
  }
  const v = calc(0)
  if (p < toks.length) throw new Error(`Unexpected ${toks[p].v}`)
  return v
}
export function formulaRefs(expr: string): string[] {
  return Array.from((expr || '').matchAll(/\[([^\]]+)\]/g)).map(m => m[1].trim())
}

/** Fails when the formula holds a sign that is not part of the language. */
export const checkFormula = (expr: string) => void tokenize(expr)
