import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FILES, OWNERS, REPORTS, RULES } from '@/features/reports/lib/reportIndex'

const PAGES = 'src/app/(dashboard)'
const processes = readdirSync('tests/db/process')
const functions = readFileSync('scripts/db-types/functions.txt', 'utf8')
const words = readdirSync('src/features', { recursive: true, encoding: 'utf8' })
  .filter(f => f.endsWith('.tsx') || f.endsWith('.ts'))
  .filter(f => !f.endsWith('reportIndex.ts'))
  .map(f => readFileSync(`src/features/${f}`, 'utf8'))
  .join('\n')

describe('the list of all reports', () => {
  it('names the 35 reports, each once', () => {
    expect(REPORTS.map(r => r.nr)).toEqual(Array.from({ length: 35 }, (_, i) => i + 1))
    expect(new Set(REPORTS.map(r => r.name)).size).toBe(35)
  })
  it.each(REPORTS)('$nr $name has a page, a tab, a function, tests and an owner that exist', r => {
    const page = r.page.startsWith('/reports/') ? '/reports/[view]' : r.page
    expect(existsSync(`${PAGES}${page}/page.tsx`)).toBe(true)
    expect(words).toContain(`'${r.tab}'`.replace(/^'|'$/g, ''))
    expect(functions).toMatch(new RegExp(`^${r.reads}\\(`, 'm'))
    for (const t of r.tests) expect(processes.filter(f => f.startsWith(t))).not.toEqual([])
    expect([RULES[r.rule], FILES[r.file], OWNERS[r.owner]].every(Boolean)).toBe(true)
  })
})
