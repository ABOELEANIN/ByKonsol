// Groups static-analysis findings by CWE into the four ISO/IEC 5055 characteristics.
// Inputs (any may be missing): reports/semgrep.json, reports/eslint-security.json, reports/npm-audit.json
// Output: reports/cwe-report.json and reports/cwe-report.md (also appended to the GitHub job summary).
// Run: node scripts/cwe-report.mjs   (see ISO/IEC 5055 page of the compliance records)
import { existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'

const map = JSON.parse(readFileSync(new URL('./cwe-5055.json', import.meta.url), 'utf8'))
const CHARS = ['security', 'reliability', 'performanceEfficiency', 'maintainability']
const read = f => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null)
const cweNum = s => Number(String(s).match(/CWE-(\d+)/i)?.[1] ?? s)

const baseline = read(new URL('./cwe-baseline.json', import.meta.url).pathname)?.reviewed ?? []
const seen = new Map()
/** Short fingerprint of the flagged code, without its spacing, so that a reformat does not count as a change. */
const codeOf = (file, from, to) => {
  if (!file || !from || !existsSync(file)) return null
  const code = readFileSync(file, 'utf8')
    .split('\n')
    .slice(from - 1, to ?? from)
    .join('\n')
    .replace(/\s+/g, '')
  return createHash('sha256').update(code).digest('hex').slice(0, 12)
}
/** Reviewed as safe: the same rule, file and code as when it was read. Changed code is open again. */
const isReviewed = f => {
  const entry = baseline.find(b => b.rule === f.rule && f.file?.endsWith(b.file))
  if (!entry?.code.includes(f.code)) return false
  seen.set(entry, (seen.get(entry) ?? 0) + 1)
  return seen.get(entry) <= entry.count
}

const findings = []
const semgrep = read('reports/semgrep.json')
for (const r of semgrep?.results ?? []) {
  const cwes = []
    .concat(r.extra?.metadata?.cwe ?? [])
    .map(cweNum)
    .filter(Boolean)
  findings.push({
    tool: 'semgrep',
    rule: r.check_id,
    file: r.path,
    line: r.start?.line,
    code: codeOf(r.path, r.start?.line, r.end?.line),
    cwes,
  })
}
const eslint = read('reports/eslint-security.json')
for (const f of eslint ?? []) {
  for (const m of f.messages) {
    const cwe = map.eslintRuleCwe[m.ruleId]
    if (!cwe) continue
    const file = f.filePath.replace(process.cwd() + '/', '')
    findings.push({
      tool: 'eslint',
      rule: m.ruleId,
      file,
      line: m.line,
      code: codeOf(file, m.line, m.endLine),
      cwes: [cwe],
    })
  }
}
const audit = read('reports/npm-audit.json')
for (const [name, v] of Object.entries(audit?.vulnerabilities ?? {})) {
  for (const via of v.via ?? []) {
    if (typeof via !== 'object') continue
    findings.push({
      tool: 'npm-audit',
      rule: via.title,
      file: name,
      line: null,
      cwes: (via.cwe ?? []).map(cweNum),
      severity: via.severity,
    })
  }
}

const sets = Object.fromEntries(CHARS.map(c => [c, new Set(map[c])]))
const totals = Object.fromEntries([...CHARS, 'other', 'reviewed'].map(c => [c, 0]))
const byCwe = {}
for (const f of findings) {
  f.reviewed = isReviewed(f)
  if (f.reviewed) {
    totals.reviewed += 1
    continue
  }
  let placed = false
  for (const c of CHARS) {
    if (f.cwes.some(n => sets[c].has(n))) {
      totals[c] += 1
      placed = true
    }
  }
  if (!placed) totals.other += 1
  for (const n of f.cwes.length ? f.cwes : ['none']) byCwe[n] = (byCwe[n] ?? 0) + 1
}

const report = { date: new Date().toISOString(), commit: process.env.GITHUB_SHA ?? null, totals, byCwe, findings }
mkdirSync('reports', { recursive: true })
writeFileSync('reports/cwe-report.json', JSON.stringify(report, null, 2))
const md = [
  '## ISO/IEC 5055 weakness count',
  '',
  '| Characteristic | Findings |',
  '| --- | --- |',
  ...CHARS.map(c => `| ${c} | ${totals[c]} |`),
  `| other (CWE not in the 5055 lists) | ${totals.other} |`,
  `| reviewed and judged safe (scripts/cwe-baseline.json) | ${totals.reviewed} |`,
  '',
  '| CWE | Findings |',
  '| --- | --- |',
  ...Object.entries(byCwe)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `| ${k === 'none' ? 'no CWE' : `CWE-${k}`} | ${v} |`),
  '',
].join('\n')
writeFileSync('reports/cwe-report.md', md)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md)
console.log(md)
if (process.env.GITHUB_ACTIONS) {
  // Each open finding as a warning on its line (GitHub shows the first 10 per step).
  for (const f of findings.filter(x => !x.reviewed))
    console.log(
      `::warning file=${f.file},line=${f.line ?? 1},title=${f.tool} ${f.rule}::CWE ${f.cwes.join(', ') || 'none'}`,
    )
  // One annotation with the totals, so the count shows on the pull request without opening the artifact.
  const tools = [...new Set(findings.map(f => f.tool))].join(', ') || 'none'
  const top = Object.entries(byCwe)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k, v]) => `${k === 'none' ? 'no CWE' : `CWE-${k}`}: ${v}`)
    .join('; ')
  console.log(
    `::notice title=ISO/IEC 5055 weakness count::${CHARS.map(c => `${c} ${totals[c]}`).join(', ')}, other ${totals.other}, reviewed ${totals.reviewed} (tools: ${tools}). Top: ${top}`,
  )
}
if (process.env.CWE_STRICT === '1') {
  // npm audit has its own gate in security.yml (high or critical, production packages).
  const open = findings.filter(f => !f.reviewed && f.tool !== 'npm-audit')
  const missing = Object.entries({ semgrep, eslint }).filter(([, r]) => !r)
  for (const [tool] of missing) console.error(`No ${tool} report: the scan did not run, so this check cannot pass.`)
  for (const f of open) console.error(`${f.file}:${f.line ?? 1}  ${f.rule}  code ${f.code}`)
  if (open.length)
    console.error(
      `${open.length} open code finding(s). Fix them, or read the code and add or renew its entry in scripts/cwe-baseline.json (reason, date, code).`,
    )
  const stale = baseline.filter(b => (seen.get(b) ?? 0) < b.count)
  if (!missing.length)
    for (const b of stale)
      console.warn(`${b.file}  ${b.rule}: ${b.count} reviewed, ${seen.get(b) ?? 0} found. Remove or correct the entry.`)
  if (open.length || missing.length) process.exit(1)
}
