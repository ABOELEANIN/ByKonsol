import type { Db } from '@/infra/supabase/types'
import { userNames } from '../data/reads'
// Company document frame (owner 15 Dec 2026): header, footer, stamp and watermark that every generated
// document of a company uses. Settings are kept per company (rpc fn_doc_settings_get / fn_doc_settings_save)
// and edited by the Logistics Manager or Logistics Director on /document-settings.
// Each document type (invoice, packing list, bill of lading ...) can have its own paper, orientation and design: pass docType.
// Use: const html = renderDocument(settings, { title, bodyHtml }); printHtml(html)
//  or: await printCompanyDocument(supabase, { title, bodyHtml })  (reads the settings of the current company)

export type DocHeader = {
  show?: boolean
  logo?: string
  logo2?: string
  layout?: 'split' | 'left' | 'center' | 'right'
  name?: string
  name2?: string
  lines?: string
  logoH?: number
  line?: boolean
}
export type DocFooter = {
  show?: boolean
  left?: string
  center?: string
  right?: string
  logo?: string
  line?: boolean
  date?: boolean
}
export type DocStamp = {
  show?: boolean
  image?: string
  where?: 'end' | 'every'
  pos?: 'left' | 'center' | 'right'
  size?: number
  opacity?: number
  sigOpacity?: number
  rotate?: number
  caption?: string
  font?: string
}
export type DocWatermark = {
  kind?: 'none' | 'text' | 'image'
  text?: string
  image?: string
  opacity?: number
  angle?: number
  size?: number
  color?: string
}
export type Paper = 'A4' | 'Letter' | 'A5' | 'A3' | 'Legal'
export type Orient = 'portrait' | 'landscape'
export type DocPart = 'header' | 'footer' | 'stamp' | 'watermark'
/** Settings of one document type. paper / orient empty = company default. A part (header ...) present here = own design for this type, else the company's. */
export type DocTypeCfg = {
  paper?: Paper | ''
  orient?: Orient | ''
  title?: string
  header?: DocHeader
  footer?: DocFooter
  stamp?: DocStamp
  watermark?: DocWatermark
}
export type DocSettings = {
  paper?: Paper
  orient?: Orient
  pageNo?: boolean
  printDate?: boolean
  printedBy?: boolean
  dir?: 'ltr' | 'rtl'
  accent?: string
  header?: DocHeader
  footer?: DocFooter
  stamp?: DocStamp
  watermark?: DocWatermark
  types?: Record<string, DocTypeCfg>
  docTypes?: DocType[]
}

/** Document types (owner 16 Dec 2026): each can have its own paper size, orientation and design. Keys are stable, labels are English (translated by the app). */
export type DocType = { key: string; label: string }
/** Built-in list; a company that added, renamed or removed types keeps its own list in settings.docTypes. */
const DOC_TYPES: DocType[] = [
  { key: 'commercial_invoice', label: 'Commercial Invoice' },
  { key: 'proforma_invoice', label: 'Proforma Invoice' },
  { key: 'packing_list', label: 'Packing List' },
  { key: 'customs_declaration', label: 'Customs Declaration' },
  { key: 'bill_of_lading', label: 'Bill of Lading' },
  { key: 'air_waybill', label: 'Air Waybill' },
  { key: 'road_consignment_note', label: 'Road Consignment Note (CMR)' },
  { key: 'certificate_of_origin', label: 'Certificate of Origin' },
  { key: 'shipping_instructions', label: 'Shipping Instructions' },
  { key: 'booking_confirmation', label: 'Booking Confirmation' },
  { key: 'arrival_notice', label: 'Arrival Notice' },
  { key: 'delivery_note', label: 'Delivery Note' },
  { key: 'purchase_order', label: 'Purchase Order' },
  { key: 'sales_order', label: 'Sales Order' },
  { key: 'request_for_quotation', label: 'Request for Quotation' },
  { key: 'quotation', label: 'Quotation' },
  { key: 'credit_note', label: 'Credit Note' },
  { key: 'debit_note', label: 'Debit Note' },
]
/** Handwriting fonts for the signature text under the stamp (Google Fonts, free licence). First = default. */
export const SIG_FONTS: string[] = [
  'Great Vibes',
  'Dancing Script',
  'Allura',
  'Alex Brush',
  'Sacramento',
  'Pinyon Script',
  'Parisienne',
  'Mr Dafoe',
  'Herr Von Muellerhoff',
  'Monsieur La Doulaise',
  'Mrs Saint Delafield',
  'Arizonia',
  'Yellowtail',
  'Satisfy',
  'Kaushan Script',
  'Homemade Apple',
  'La Belle Aurore',
  'Cedarville Cursive',
  'Meddon',
  'Caveat',
  'Marck Script',
  'Italianno',
  'Tangerine',
  'Rouge Script',
  'Aref Ruqaa',
]
/** Fallback for scripts the chosen font has no letters for (Arabic: Ruqaa handwriting), then the computer's own script fonts. */
const SIG_FALLBACK = "'Aref Ruqaa','Segoe Script','Brush Script MT','Snell Roundhand','Lucida Handwriting',cursive"
export const sigFont = (f?: string) => (f && SIG_FONTS.includes(f) ? f : SIG_FONTS[0])
export const sigFontCss = (f?: string) => `'${sigFont(f)}',${SIG_FALLBACK}`
/** Google Fonts stylesheet URL for some fonts of SIG_FONTS. */
export const sigFontsUrl = (list: string[]) =>
  'https://fonts.googleapis.com/css2?' +
  Array.from(new Set(list.filter(f => SIG_FONTS.includes(f)).concat('Aref Ruqaa')))
    .map(f => 'family=' + f.replace(/ /g, '+'))
    .join('&') +
  '&display=swap'

/** The document types of a company (its own list once it changed one, else the built-in list). */
export const docTypesOf = (s?: DocSettings | null): DocType[] =>
  Array.isArray(s?.docTypes) ? (s!.docTypes as DocType[]) : DOC_TYPES

/** The settings one document type really uses: company default + that type's paper, orientation and own parts. */
export function resolveDocSettings(s: DocSettings | null | undefined, docType?: string | null): DocSettings {
  const base: DocSettings = { ...(s || {}) }
  delete base.types
  delete base.docTypes
  const t = docType ? s?.types?.[docType] : undefined
  if (!t) return base
  const out: DocSettings = { ...base, paper: t.paper || base.paper, orient: t.orient || base.orient }
  for (const k of ['header', 'footer', 'stamp', 'watermark'] as DocPart[]) if (t[k]) out[k] = t[k]
  return out
}

/** The frame of a printed part of a page: the paper of its document type turned as that type says, else as the page asks. */
export function frameFor(
  s: DocSettings | null | undefined,
  { docType, orient, rtl }: { docType?: string; orient: Orient; rtl: boolean },
): DocSettings {
  const base = resolveDocSettings(s, docType)
  const own = docType && s?.types?.[docType]?.orient
  return { ...base, orient: own || orient, dir: rtl ? 'rtl' : base.dir }
}

export const DOC_DEFAULTS: Required<
  Pick<DocSettings, 'paper' | 'orient' | 'dir' | 'accent' | 'pageNo' | 'printDate' | 'printedBy'>
> & { header: DocHeader; footer: DocFooter; stamp: DocStamp; watermark: DocWatermark } = {
  paper: 'A4',
  orient: 'portrait',
  dir: 'ltr',
  accent: '#1E3A8A',
  pageNo: true,
  printDate: true,
  printedBy: true,
  header: { show: true, layout: 'split', logoH: 18, line: true, name: '', name2: '', lines: '' },
  footer: { show: true, left: '', center: '', right: '', line: true, date: false },
  stamp: {
    show: false,
    where: 'end',
    pos: 'right',
    size: 38,
    opacity: 0.9,
    sigOpacity: 1,
    rotate: -8,
    caption: '',
    font: 'Great Vibes',
  },
  watermark: { kind: 'none', text: 'CONFIDENTIAL', opacity: 0.08, angle: 35, size: 72, color: '#000000' },
}

export function withDefaults(s?: DocSettings | null): typeof DOC_DEFAULTS {
  const v = s || {}
  return {
    paper: v.paper && PAPER_MM[v.paper] ? v.paper : DOC_DEFAULTS.paper,
    orient: v.orient === 'landscape' ? 'landscape' : 'portrait',
    dir: v.dir || DOC_DEFAULTS.dir,
    accent: v.accent || DOC_DEFAULTS.accent,
    pageNo: v.pageNo !== false,
    printDate: v.printDate ?? v.footer?.date ?? DOC_DEFAULTS.printDate,
    printedBy: v.printedBy !== false,
    header: { ...DOC_DEFAULTS.header, ...v.header },
    footer: { ...DOC_DEFAULTS.footer, ...v.footer },
    stamp: { ...DOC_DEFAULTS.stamp, ...v.stamp },
    watermark: { ...DOC_DEFAULTS.watermark, ...v.watermark },
  }
}

export function esc(t: unknown): string {
  return String(t ?? '').replace(
    /[&<>"']/g,
    c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c],
  )
}
const img = (src?: string) => (src && /^(data:image\/|https:\/\/)/.test(src) ? esc(src) : '')
const lines = (t?: string) =>
  String(t || '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .map(l => `<div>${esc(l)}</div>`)
    .join('')
const num = (v: unknown, d: number, lo: number, hi: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d
}

/** Paper width x height in mm (portrait). */
export const PAPER_MM: Record<Paper, [number, number]> = {
  A4: [210, 297],
  Letter: [215.9, 279.4],
  A5: [148, 210],
  A3: [297, 420],
  Legal: [215.9, 355.6],
}
export const PAPERS: Paper[] = ['A4', 'Letter', 'A5', 'A3', 'Legal']
/** Screen size in px (96 dpi) of a paper in an orientation. */
export function paperPx(paper?: Paper, orient?: Orient): [number, number] {
  const [w, h] = PAPER_MM[paper && PAPER_MM[paper] ? paper : 'A4']
  const px: [number, number] = [Math.round((w * 96) / 25.4), Math.round((h * 96) / 25.4)]
  return orient === 'landscape' ? [px[1], px[0]] : px
}

/** Print date and time with the time zone, e.g. "16 Dec 2026, 01:32 (Africa/Cairo, UTC+02:00)". */
function printStamp(lang?: string, d: Date = new Date()): string {
  const off = -d.getTimezoneOffset(),
    a = Math.abs(off)
  const utc = `UTC${off >= 0 ? '+' : '-'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`
  let tz = '',
    when = ''
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    /* old browser */
  }
  try {
    when = new Intl.DateTimeFormat((lang || 'en') + '-u-nu-latn', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(d)
  } catch {
    when = d.toISOString().slice(0, 16).replace('T', ' ')
  }
  return `${when} (${tz && tz !== 'UTC' && tz !== 'Etc/UTC' ? tz + ', ' : ''}${utc})`
}

type Settled = ReturnType<typeof withDefaults>
const COLOR = /^#[0-9a-fA-F]{3,8}$/
const picture = (src: string | undefined, cls: string) =>
  img(src) ? `<img class="${cls}" src="${img(src)}" alt="">` : ''
const when = (yes: unknown, html: string) => (yes ? html : '')

const hasHeader = (h: DocHeader) =>
  h.show !== false && [img(h.logo), img(h.logo2), h.name, h.name2, h.lines].some(Boolean)
const hasFooter = (f: DocFooter) => f.show !== false && [f.left, f.center, f.right, img(f.logo)].some(Boolean)

function headerHtml(h: DocHeader) {
  if (!hasHeader(h)) return ''
  const names = `${when(h.name, `<div class="n1">${esc(h.name)}</div>`)}${when(h.name2, `<div class="n2">${esc(h.name2)}</div>`)}`
  const nameBlock = `<div class="nm">${names}<div class="ln">${lines(h.lines)}</div></div>`
  const lay = h.layout || 'split'
  const row = lay === 'split' ? ['hrow', '<div class="sp"></div>'] : [`hrow ${lay}`, '']
  return `<div class="${row[0]}">${picture(h.logo, 'lg')}${row[1]}${nameBlock}${picture(h.logo2, 'lg')}</div>`
}
const footerHtml = (f: DocFooter) =>
  when(
    hasFooter(f),
    `<div class="frow"><div class="fc l">${lines(f.left)}</div><div class="fc c">${picture(f.logo, 'fl')}${lines(f.center)}</div><div class="fc r">${lines(f.right)}</div></div>`,
  )

/** The words or picture behind the text of every page. */
function watermarkHtml(w: DocWatermark) {
  const opacity = num(w.opacity, 0.08, 0.02, 0.6),
    turn = `rotate(${-num(w.angle, 35, -90, 90)}deg)`,
    size = num(w.size, 72, 16, 200)
  if (w.kind === 'text' && w.text)
    return `<div class="wm"><div style="transform:${turn};font-size:${size}pt;color:${COLOR.test(w.color || '') ? w.color : '#000'};opacity:${opacity};font-weight:800;white-space:nowrap;letter-spacing:.06em">${esc(w.text)}</div></div>`
  if (w.kind === 'image' && img(w.image))
    return `<div class="wm"><img src="${img(w.image)}" alt="" style="width:${size * 1.6}mm;max-width:90%;opacity:${opacity};transform:${turn}"></div>`
  return ''
}

const SIDE: Record<string, string> = { left: 'flex-start', center: 'center' }
/** The stamp with its signature: at the end of the text, or at the bottom of every page. `bottom` is in mm. */
function stampHtml(st: DocStamp, bottom: number) {
  if (!st.show || !img(st.image)) return { end: '', every: '' }
  const signature = when(
    st.caption,
    `<div class="stc" style="opacity:${num(st.sigOpacity, 1, 0.1, 1)}">${esc(st.caption)}</div>`,
  )
  const stamp = `<div class="stp"><img src="${img(st.image)}" alt="" style="width:${num(st.size, 38, 15, 90)}mm;opacity:${num(st.opacity, 0.9, 0.1, 1)};transform:rotate(${num(st.rotate, -8, -45, 45)}deg)">${signature}</div>`
  const side = `justify-content:${SIDE[st.pos || ''] || 'flex-end'}`
  return st.where === 'every'
    ? { end: '', every: `<div class="stev" style="${side};bottom:${bottom}mm">${stamp}</div>` }
    : { end: `<div class="stend" style="${side}">${stamp}</div>`, every: '' }
}

type Printed = {
  lang?: string
  printedOn?: string
  printedBy?: string
  labels?: { page?: string; of?: string; printed?: string; by?: string }
  pages?: number
}
/** A text inside the style sheet of the page. */
const cssText = (t: string) =>
  '"' +
  t
    .replace(/[\\"]/g, '\\$&')
    .replace(/</g, '\\3C ')
    .replace(/[\r\n]+/g, ' ') +
  '"'
/** The strip below the pages: who printed it (owner 17 Dec 2026, bottom left), the page number and the print date. */
function bottomStrip(s: Settled, opt: Printed) {
  const L = { page: 'Page', of: 'of', printed: 'Printed', by: 'Printed by', ...(opt.labels || {}) }
  const by = when(s.printedBy && opt.printedBy, `${L.by}: ${opt.printedBy}`)
  const printed = when(s.printDate, `${L.printed}: ${opt.printedOn || printStamp(opt.lang)}`)
  if (!s.pageNo && !s.printDate && !by) return { height: 0, css: '', html: '' }
  const height = 7 // the bottom page margin in mm
  const box = 'font-family:Arial,sans-serif;font-size:7.5pt;color:#555;vertical-align:top;padding-top:1mm'
  const number = `@bottom-center{content:${cssText(L.page + ' ')} counter(page) ${cssText(' ' + L.of + ' ')} counter(pages);${box}}`
  const left = `@bottom-left{content:${cssText(by)};${box};text-align:left;padding-left:14mm}`
  const right = `@bottom-right{content:${cssText(printed)};${box};text-align:right;padding-right:14mm}`
  return {
    height,
    css: `@page{margin:0 0 ${height}mm 0;${when(s.pageNo, number)}${when(by, left)}${when(printed, right)}}`,
    html: `<div class="mbs"><span>${esc(by)}</span><span>${when(s.pageNo, esc(`${L.page} 1 ${L.of} ${opt.pages || 1}`))}</span><span>${esc(printed)}</span></div>`,
  }
}
/** On the screen the strip is drawn; a printer puts it in the margin of the page. */
const stripOnScreen = (mm: number) =>
  when(
    mm,
    `.ftr{bottom:${mm}mm}.stev{margin-bottom:${mm}mm}.mbs{position:fixed;left:0;right:0;bottom:0;height:${mm}mm;padding:1mm 14mm 0;box-sizing:border-box;display:flex;font:7.5pt Arial,sans-serif;color:#555;z-index:2}.mbs span{flex:1}.mbs span:nth-child(2){text-align:center}.mbs span:nth-child(3){text-align:right}`,
  )

/** The style sheet of a document. H and F are the heights of its header and footer in mm. */
function documentCss(s: Settled, H: number, F: number, strip: { height: number; css: string }) {
  const { header: h, footer: f, stamp: st } = s
  const acc = COLOR.test(s.accent) ? s.accent : DOC_DEFAULTS.accent
  const logoH = num(h.logoH, 18, 8, 40)
  const paper = `${/^L/.test(s.paper) ? s.paper.toLowerCase() : s.paper} ${s.orient}`
  return `@page{size:${paper};margin:0}
${strip.css}
html,body{margin:0;padding:0;background:#fff}
body{font-family:Arial,'Segoe UI','Noto Sans','Noto Sans Arabic','Noto Sans SC',sans-serif;color:#111;font-size:10.5pt;line-height:1.4;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.hdr{position:fixed;top:0;left:0;right:0;height:${H}mm;padding:8mm 14mm 0;box-sizing:border-box;z-index:2;background:transparent}
.hrow{display:flex;align-items:center;gap:5mm;height:${H - 11}mm;${h.line ? `border-bottom:0.6mm solid ${acc};` : ''}padding-bottom:2mm}
.hrow.center{flex-direction:column;justify-content:center;text-align:center;gap:1mm}.hrow.center .lg{height:${Math.max(8, logoH - 6)}mm}
.hrow.right{flex-direction:row-reverse;text-align:end}.hrow.left .nm{text-align:start}
.hrow .sp{flex:1}.hrow .nm{text-align:end}.hrow.center .nm{text-align:center}
.lg{height:${logoH}mm;max-width:60mm;object-fit:contain}
.n1{font-size:14pt;font-weight:700;color:${acc};letter-spacing:.02em}.n2{font-size:10.5pt;font-weight:600;color:#333}
.ln{font-size:8.5pt;color:#444;line-height:1.35}
.ftr{position:fixed;bottom:0;left:0;right:0;height:${F}mm;padding:0 14mm 7mm;box-sizing:border-box;z-index:2;display:flex;align-items:flex-end}
.frow{display:flex;width:100%;gap:4mm;font-size:8pt;color:#444;${f.line ? `border-top:0.4mm solid ${acc};` : ''}padding-top:2mm}
.fc{flex:1}.fc.c{text-align:center}.fc.r{text-align:end}.fl{height:8mm;object-fit:contain;display:block;margin:0 auto 1mm}.dt{margin-top:.5mm}
.wm{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:0;overflow:hidden}
table.pg{width:100%;border-collapse:collapse;position:relative;z-index:1}
table.pg>thead>tr>td{height:${H + 4}mm;padding:0}table.pg>tfoot>tr>td{height:${F + 2}mm;padding:0}
table.pg>tbody>tr>td{padding:0 14mm}
.stend{display:flex;margin-top:8mm;break-inside:avoid}
.stev{position:fixed;left:14mm;right:14mm;display:flex;z-index:3;pointer-events:none}
.stp{text-align:center}.stc{font-family:${sigFontCss(st.font)};font-size:17pt;line-height:1.1;color:#1b2a4a;margin-top:1mm;white-space:nowrap}
h1.doc-title{font-size:15pt;margin:0 0 4mm;color:${acc};letter-spacing:.04em}
.doc table{border-collapse:collapse;width:100%}.doc th,.doc td{border:0.3mm solid #bbb;padding:1.6mm 2.2mm;text-align:start;font-size:9.5pt}.doc th{background:#f1f3f7}
@media screen{body{min-height:100vh}${stripOnScreen(strip.height)}}
@media print{.mbs{display:none}}
`
}

/** Full printable HTML page (one document, any number of pages). Header, footer and watermark repeat on every page. */
export function renderDocument(
  raw: DocSettings | null | undefined,
  opt: Printed & { title?: string; bodyHtml: string },
): string {
  const s = withDefaults(raw)
  const H = hasHeader(s.header) ? Math.max(30, num(s.header.logoH, 18, 8, 40) + 16) : 12,
    F = hasFooter(s.footer) ? 24 : 12
  const strip = bottomStrip(s, opt)
  const stamp = stampHtml(s.stamp, F + 2)
  const signs = when(
    s.stamp.show && s.stamp.caption,
    `<link rel="stylesheet" href="${esc(sigFontsUrl([sigFont(s.stamp.font)]))}">`,
  )
  return `<!DOCTYPE html><html lang="${esc(opt.lang || 'en')}" dir="${s.dir === 'rtl' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(opt.title || 'Document')}</title>${signs}
<style>
${documentCss(s, H, F, strip)}</style></head><body>
${watermarkHtml(s.watermark)}${strip.html}<div class="hdr">${headerHtml(s.header)}</div><div class="ftr">${footerHtml(s.footer)}</div>${stamp.every}
<table class="pg"><thead><tr><td></td></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody><tr><td><div class="doc">${when(opt.title, `<h1 class="doc-title">${esc(opt.title)}</h1>`)}${opt.bodyHtml}</div>${stamp.end}</td></tr></tbody></table>
</body></html>`
}

/** Opens the document in a new tab (or in a window that is already open) and starts the browser's print dialog (choose "Save as PDF" for a PDF). */
export function printHtml(html: string, w: Window | null = window.open('', '_blank')): boolean {
  if (!w) return false
  w.document.open()
  w.document.write(html)
  w.document.close()
  const fire = () => {
    try {
      w.focus()
      w.print()
    } catch {
      /* the user can still print from the tab */
    }
  }
  let done = false
  const go = () => {
    if (done) return
    done = true
    const f = w.document.fonts
    if (f?.ready) Promise.race([f.ready, new Promise(r => setTimeout(r, 2500))]).then(() => setTimeout(fire, 100))
    else fire()
  }
  const imgs = Array.from(w.document.images)
  let left = imgs.filter(i => !i.complete).length
  if (!left) setTimeout(go, 250)
  else
    imgs.forEach(i => {
      if (!i.complete)
        i.addEventListener('load', () => {
          if (--left === 0) setTimeout(go, 150)
        })
      i.addEventListener('error', () => {
        if (--left === 0) setTimeout(go, 150)
      })
    })
  return true
}

/** Name of the signed-in person (the real user, also while acting as someone else): users.full_name, else user name, else e-mail. */
export async function currentUserName(supabase: Db): Promise<string> {
  try {
    const { data: a } = await supabase.auth.getUser()
    const u = a?.user
    if (!u) return ''
    const { data } = await userNames(supabase, u.id)
    const names = [data?.full_name, data?.username, u.user_metadata?.full_name, data?.email, u.email]
    return String(names.find(Boolean) || '').trim()
  } catch {
    return ''
  }
}

/** Reads the document settings of a company (default: the company the user works in now). */

/** Any generated document: wraps the body in the company's header, footer, stamp and watermark and prints it. */
