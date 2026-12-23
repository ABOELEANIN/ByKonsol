import { todayIso } from '@/shared/lib/format'

/* ---------------- Calculated fields: a small, safe formula language ----------------
   [field_key] refers to another field · numbers, "text" · + - * / % ^ · & joins text
   comparisons = <> < > <= >= · IF(cond, a, b) · ROUND(x, n) · MIN · MAX · ABS · SUM
   DAYS(later, earlier) = days between two dates · TODAY() */
type Tok = { t: 'num' | 'str' | 'ref' | 'id' | 'op' | '(' | ')' | ','; v: string }
function tokenize(s: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (/\s/.test(c)) {
      i++
      continue
    }
    if (c === '[') {
      const j = s.indexOf(']', i)
      if (j < 0) throw new Error('Missing ]')
      out.push({ t: 'ref', v: s.slice(i + 1, j).trim() })
      i = j + 1
      continue
    }
    if (c === '"') {
      const j = s.indexOf('"', i + 1)
      if (j < 0) throw new Error('Missing "')
      out.push({ t: 'str', v: s.slice(i + 1, j) })
      i = j + 1
      continue
    }
    if (/[0-9.]/.test(c)) {
      let j = i
      while (j < s.length && /[0-9.]/.test(s[j])) j++
      out.push({ t: 'num', v: s.slice(i, j) })
      i = j
      continue
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i
      while (j < s.length && /[A-Za-z0-9_]/.test(s[j])) j++
      out.push({ t: 'id', v: s.slice(i, j).toUpperCase() })
      i = j
      continue
    }
    const two = s.slice(i, i + 2)
    if (['<=', '>=', '<>'].includes(two)) {
      out.push({ t: 'op', v: two })
      i += 2
      continue
    }
    if ('+-*/%^&=<>'.includes(c)) {
      out.push({ t: 'op', v: c })
      i++
      continue
    }
    if (c === '(' || c === ')' || c === ',') {
      out.push({ t: c, v: c })
      i++
      continue
    }
    throw new Error(`Unexpected "${c}"`)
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
export function evalFormula(expr: string, get: Get): unknown {
  const toks = tokenize(expr)
  let p = 0
  const peek = () => toks[p]
  function primary(): unknown {
    const t = toks[p++]
    if (!t) throw new Error('Formula ends too early')
    if (t.t === 'num') return Number(t.v)
    if (t.t === 'str') return t.v
    if (t.t === 'ref') return get(t.v)
    if (t.t === 'op' && t.v === '-') return -toNum(primary())
    if (t.t === '(') {
      const v = expr2(0)
      if (toks[p++]?.t !== ')') throw new Error('Missing )')
      return v
    }
    if (t.t === 'id') {
      if (t.v === 'TRUE') return true
      if (t.v === 'FALSE') return false
      if (toks[p]?.t !== '(') throw new Error(`Unknown name ${t.v} — put field keys in [brackets]`)
      p++
      const args: unknown[] = []
      if (toks[p]?.t !== ')') {
        do {
          args.push(expr2(0))
        } while (toks[p]?.t === ',' && ++p)
      }
      if (toks[p++]?.t !== ')') throw new Error('Missing )')
      switch (t.v) {
        case 'IF':
          return args[0] ? args[1] : args[2]
        case 'ROUND': {
          const f = Math.pow(10, toNum(args[1]))
          return Math.round(toNum(args[0]) * f) / f
        }
        case 'MIN':
          return Math.min(...args.map(toNum))
        case 'MAX':
          return Math.max(...args.map(toNum))
        case 'SUM':
          return args.reduce((s: number, a) => s + toNum(a), 0)
        case 'ABS':
          return Math.abs(toNum(args[0]))
        case 'TODAY':
          return todayIso()
        case 'DAYS': {
          const a = toDate(args[0]),
            b = toDate(args[1])
          return a && b ? Math.round((a.getTime() - b.getTime()) / 86400000) : ''
        }
        default:
          throw new Error(`Unknown function ${t.v}`)
      }
    }
    throw new Error(`Unexpected ${t.v}`)
  }
  function expr2(min: number): unknown {
    let l = primary()
    while (peek()?.t === 'op' && PREC[peek().v] >= min && PREC[peek().v] !== undefined) {
      const op = toks[p++].v
      const r = expr2(PREC[op] + (op === '^' ? 0 : 1))
      switch (op) {
        case '+':
          l = toNum(l) + toNum(r)
          break
        case '-':
          l = toNum(l) - toNum(r)
          break
        case '*':
          l = toNum(l) * toNum(r)
          break
        case '/':
          l = toNum(r) === 0 ? '' : toNum(l) / toNum(r)
          break
        case '%':
          l = toNum(r) === 0 ? '' : toNum(l) % toNum(r)
          break
        case '^':
          l = Math.pow(toNum(l), toNum(r))
          break
        case '&':
          l = `${l ?? ''}${r ?? ''}`
          break
        case '=':
          l = String(l) === String(r)
          break
        case '<>':
          l = String(l) !== String(r)
          break
        case '<':
          l = toNum(l) < toNum(r)
          break
        case '>':
          l = toNum(l) > toNum(r)
          break
        case '<=':
          l = toNum(l) <= toNum(r)
          break
        case '>=':
          l = toNum(l) >= toNum(r)
          break
      }
    }
    return l
  }
  const v = expr2(0)
  if (p < toks.length) throw new Error(`Unexpected ${toks[p].v}`)
  return v
}
export function formulaRefs(expr: string): string[] {
  return Array.from((expr || '').matchAll(/\[([^\]]+)\]/g)).map(m => m[1].trim())
}

/** Fails when the formula holds a sign that is not part of the language. */
export const checkFormula = (expr: string) => void tokenize(expr)
