// Speed limit per page: how much script a browser downloads (gzip) before a screen works. Runs after `npm run build`.
// Usage: node scripts/page-weight.mjs. A page over its limit fails the build check: load the heavy part later with
// next/dynamic, or raise the limit here and say why in the pull request.
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

// 240 until 30 Dec 2026: three pages stood at the limit, and dates in the zone of the person come with every page. 242 until
// 1 Jan 2027: links know the address of a page in the side menu, and the link of Next.js (3 KB) comes with every page that has one;
// and every part that loads later, such as the window of the vehicles, has its name in a list that every page loads (1 KB).
// 246 until containers and ULDs had pictures by their code, 2 Jan 2027
const LIMIT_KB = 247
const HEAVIER = {
  '/(dashboard)/inbox': 331, // e-mail editor and message cleaner
  '/(dashboard)/inbox/personal': 331,
  '/(dashboard)/inbox/shared': 331,
  '/(dashboard)/my-map': 275, // the globe itself loads later
  '/(dashboard)/my-map/full': 275, // the same screen over the whole window
  '/(dashboard)/templates/[id]': 270, // the process drawing board
  '/(dashboard)/platform/organizations': 255,
  '/(dashboard)/platform/menu': 255,
}
const { pages } = JSON.parse(readFileSync('.next/app-build-manifest.json', 'utf8'))
const size = new Map()
const kb = file => {
  if (!size.has(file)) size.set(file, gzipSync(readFileSync(`.next/${file}`)).length / 1024)
  return size.get(file)
}
const rows = Object.keys(pages)
  .filter(p => p.endsWith('/page'))
  .map(p => {
    const page = p.slice(0, -5) || '/'
    const files = new Set([...(pages['/layout'] || []), ...pages[p]].filter(f => f.endsWith('.js')))
    return { page, kb: [...files].reduce((n, f) => n + kb(f), 0), limit: HEAVIER[page] || LIMIT_KB }
  })
  .sort((a, b) => b.kb - a.kb)
if (rows.length < 40) throw new Error(`Only ${rows.length} pages found in .next: run npm run build first`)
for (const r of rows.slice(0, 12)) console.log(`${r.kb.toFixed(0).padStart(4)} KB of ${r.limit}  ${r.page}`)
const over = rows.filter(r => r.kb > r.limit)
for (const r of over) console.error(`Too heavy: ${r.page} is ${r.kb.toFixed(0)} KB, the limit is ${r.limit} KB`)
console.log(`${rows.length} pages, ${over.length} over the limit.`)
if (over.length) process.exit(1)
