// Company document frame (owner 15 Dec 2026): header, footer, stamp and watermark that every generated
// document of a company uses. Settings are kept per company (rpc fn_doc_settings_get / fn_doc_settings_save)
// and edited by the Logistics Manager or Logistics Director on /document-settings.
// Each document type (invoice, packing list, bill of lading ...) can have its own paper, orientation and design: pass docType.
// Use: const html = renderDocument(settings, { title, bodyHtml }); printHtml(html)
//  or: await printCompanyDocument(supabase, { title, bodyHtml })  (reads the settings of the current company)

export type DocHeader = { show?: boolean; logo?: string; logo2?: string; layout?: 'split' | 'left' | 'center' | 'right'; name?: string; name2?: string; lines?: string; logoH?: number; line?: boolean }
export type DocFooter = { show?: boolean; left?: string; center?: string; right?: string; logo?: string; line?: boolean; date?: boolean }
export type DocStamp = { show?: boolean; image?: string; where?: 'end' | 'every'; pos?: 'left' | 'center' | 'right'; size?: number; opacity?: number; sigOpacity?: number; rotate?: number; caption?: string; font?: string }
export type DocWatermark = { kind?: 'none' | 'text' | 'image'; text?: string; image?: string; opacity?: number; angle?: number; size?: number; color?: string }
export type Paper = 'A4' | 'Letter' | 'A5' | 'A3' | 'Legal'
export type Orient = 'portrait' | 'landscape'
export type DocPart = 'header' | 'footer' | 'stamp' | 'watermark'
/** Settings of one document type. paper / orient empty = company default. A part (header ...) present here = own design for this type, else the company's. */
export type DocTypeCfg = { paper?: Paper | ''; orient?: Orient | ''; title?: string; header?: DocHeader; footer?: DocFooter; stamp?: DocStamp; watermark?: DocWatermark }
export type DocSettings = { paper?: Paper; orient?: Orient; pageNo?: boolean; printDate?: boolean; printedBy?: boolean; dir?: 'ltr' | 'rtl'; accent?: string; header?: DocHeader; footer?: DocFooter; stamp?: DocStamp; watermark?: DocWatermark; types?: Record<string, DocTypeCfg>; docTypes?: DocType[] }

/** Document types (owner 16 Dec 2026): each can have its own paper size, orientation and design. Keys are stable, labels are English (translated by the app). */
export type DocType = { key: string; label: string }
/** Built-in list; a company that added, renamed or removed types keeps its own list in settings.docTypes. */
export const DOC_TYPES: DocType[] = [
  { key: 'commercial_invoice', label: 'Commercial Invoice' }, { key: 'proforma_invoice', label: 'Proforma Invoice' },
  { key: 'packing_list', label: 'Packing List' }, { key: 'customs_declaration', label: 'Customs Declaration' },
  { key: 'bill_of_lading', label: 'Bill of Lading' }, { key: 'air_waybill', label: 'Air Waybill' },
  { key: 'road_consignment_note', label: 'Road Consignment Note (CMR)' }, { key: 'certificate_of_origin', label: 'Certificate of Origin' },
  { key: 'shipping_instructions', label: 'Shipping Instructions' }, { key: 'booking_confirmation', label: 'Booking Confirmation' },
  { key: 'arrival_notice', label: 'Arrival Notice' }, { key: 'delivery_note', label: 'Delivery Note' },
  { key: 'purchase_order', label: 'Purchase Order' }, { key: 'sales_order', label: 'Sales Order' },
  { key: 'request_for_quotation', label: 'Request for Quotation' }, { key: 'quotation', label: 'Quotation' },
  { key: 'credit_note', label: 'Credit Note' }, { key: 'debit_note', label: 'Debit Note' },
]
/** Handwriting fonts for the signature text under the stamp (Google Fonts, free licence). First = default. */
export const SIG_FONTS: string[] = ['Great Vibes', 'Dancing Script', 'Allura', 'Alex Brush', 'Sacramento', 'Pinyon Script', 'Parisienne', 'Mr Dafoe',
  'Herr Von Muellerhoff', 'Monsieur La Doulaise', 'Mrs Saint Delafield', 'Arizonia', 'Yellowtail', 'Satisfy', 'Kaushan Script', 'Homemade Apple',
  'La Belle Aurore', 'Cedarville Cursive', 'Meddon', 'Caveat', 'Marck Script', 'Italianno', 'Tangerine', 'Rouge Script', 'Aref Ruqaa']
/** Fallback for scripts the chosen font has no letters for (Arabic: Ruqaa handwriting), then the computer's own script fonts. */
const SIG_FALLBACK = "'Aref Ruqaa','Segoe Script','Brush Script MT','Snell Roundhand','Lucida Handwriting',cursive"
export const sigFont = (f?: string) => (f && SIG_FONTS.includes(f) ? f : SIG_FONTS[0])
export const sigFontCss = (f?: string) => `'${sigFont(f)}',${SIG_FALLBACK}`
/** Google Fonts stylesheet URL for some fonts of SIG_FONTS. */
export const sigFontsUrl = (list: string[]) => 'https://fonts.googleapis.com/css2?' + Array.from(new Set(list.filter(f => SIG_FONTS.includes(f)).concat('Aref Ruqaa'))).map(f => 'family=' + f.replace(/ /g, '+')).join('&') + '&display=swap'

/** The document types of a company (its own list once it changed one, else the built-in list). */
export const docTypesOf = (s?: DocSettings | null): DocType[] => (Array.isArray(s?.docTypes) ? (s!.docTypes as DocType[]) : DOC_TYPES)
export const docTypeLabel = (key?: string | null, s?: DocSettings | null) => docTypesOf(s).find(t => t.key === key)?.label || DOC_TYPES.find(t => t.key === key)?.label || ''

/** The settings one document type really uses: company default + that type's paper, orientation and own parts. */
export function resolveDocSettings(s: DocSettings | null | undefined, docType?: string | null): DocSettings {
  const base: DocSettings = { ...(s || {}) }
  delete base.types; delete base.docTypes
  const t = docType ? s?.types?.[docType] : undefined
  if (!t) return base
  const out: DocSettings = { ...base, paper: t.paper || base.paper, orient: t.orient || base.orient }
  for (const k of ['header', 'footer', 'stamp', 'watermark'] as DocPart[]) if (t[k]) (out as any)[k] = t[k]
  return out
}

export const DOC_DEFAULTS: Required<Pick<DocSettings, 'paper' | 'orient' | 'dir' | 'accent' | 'pageNo' | 'printDate' | 'printedBy'>> & { header: DocHeader; footer: DocFooter; stamp: DocStamp; watermark: DocWatermark } = {
  paper: 'A4', orient: 'portrait', dir: 'ltr', accent: '#1E3A8A', pageNo: true, printDate: true, printedBy: true,
  header: { show: true, layout: 'split', logoH: 18, line: true, name: '', name2: '', lines: '' },
  footer: { show: true, left: '', center: '', right: '', line: true, date: false },
  stamp: { show: false, where: 'end', pos: 'right', size: 38, opacity: 0.9, sigOpacity: 1, rotate: -8, caption: '', font: 'Great Vibes' },
  watermark: { kind: 'none', text: 'CONFIDENTIAL', opacity: 0.08, angle: 35, size: 72, color: '#000000' },
}

export function withDefaults(s?: DocSettings | null): typeof DOC_DEFAULTS {
  const v = s || {}
  return {
    paper: (v.paper && PAPER_MM[v.paper] ? v.paper : DOC_DEFAULTS.paper), orient: v.orient === 'landscape' ? 'landscape' : 'portrait', dir: v.dir || DOC_DEFAULTS.dir, accent: v.accent || DOC_DEFAULTS.accent,
    pageNo: v.pageNo !== false, printDate: v.printDate ?? (v.footer?.date ?? DOC_DEFAULTS.printDate), printedBy: v.printedBy !== false,
    header: { ...DOC_DEFAULTS.header, ...(v.header || {}) }, footer: { ...DOC_DEFAULTS.footer, ...(v.footer || {}) },
    stamp: { ...DOC_DEFAULTS.stamp, ...(v.stamp || {}) }, watermark: { ...DOC_DEFAULTS.watermark, ...(v.watermark || {}) },
  }
}

export function esc(t: unknown): string {
  return String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c])
}
const img = (src?: string) => (src && /^(data:image\/|https:\/\/)/.test(src) ? esc(src) : '')
const lines = (t?: string) => String(t || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => `<div>${esc(l)}</div>`).join('')
const num = (v: unknown, d: number, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d }

/** Paper width x height in mm (portrait). */
export const PAPER_MM: Record<Paper, [number, number]> = { A4: [210, 297], Letter: [215.9, 279.4], A5: [148, 210], A3: [297, 420], Legal: [215.9, 355.6] }
export const PAPERS: Paper[] = ['A4', 'Letter', 'A5', 'A3', 'Legal']
/** Screen size in px (96 dpi) of a paper in an orientation. */
export function paperPx(paper?: Paper, orient?: Orient): [number, number] {
  const [w, h] = PAPER_MM[paper && PAPER_MM[paper] ? paper : 'A4']
  const px: [number, number] = [Math.round(w * 96 / 25.4), Math.round(h * 96 / 25.4)]
  return orient === 'landscape' ? [px[1], px[0]] : px
}
export const PAPER_PX: Record<'A4' | 'Letter', [number, number]> = { A4: [794, 1123], Letter: [816, 1056] }

/** Print date and time with the time zone, e.g. "16 Dec 2026, 01:32 (Africa/Cairo, UTC+02:00)". */
export function printStamp(lang?: string, d: Date = new Date()): string {
  const off = -d.getTimezoneOffset(), a = Math.abs(off)
  const utc = `UTC${off >= 0 ? '+' : '-'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`
  let tz = '', when = ''
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch { /* old browser */ }
  try { when = new Intl.DateTimeFormat((lang || 'en') + '-u-nu-latn', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d) }
  catch { when = d.toISOString().slice(0, 16).replace('T', ' ') }
  return `${when} (${tz && tz !== 'UTC' && tz !== 'Etc/UTC' ? tz + ', ' : ''}${utc})`
}

/** Full printable HTML page (one document, any number of pages). Header, footer and watermark repeat on every page. */
export function renderDocument(raw: DocSettings | null | undefined, opt: { title?: string; bodyHtml: string; lang?: string; printedOn?: string; printedBy?: string; labels?: { page?: string; of?: string; printed?: string; by?: string }; pages?: number }): string {
  const s = withDefaults(raw), h = s.header, f = s.footer, st = s.stamp, w = s.watermark
  const acc = /^#[0-9a-fA-F]{3,8}$/.test(s.accent) ? s.accent : DOC_DEFAULTS.accent
  const hasH = h.show !== false && !!(img(h.logo) || img(h.logo2) || h.name || h.name2 || h.lines)
  const hasF = f.show !== false && !!(f.left || f.center || f.right || img(f.logo))
  const logoH = num(h.logoH, 18, 8, 40)
  const H = hasH ? Math.max(30, logoH + 16) : 12, F = hasF ? 24 : 12
  const lay = h.layout || 'split'
  const nameBlock = `<div class="nm">${h.name ? `<div class="n1">${esc(h.name)}</div>` : ''}${h.name2 ? `<div class="n2">${esc(h.name2)}</div>` : ''}<div class="ln">${lines(h.lines)}</div></div>`
  const logo = img(h.logo) ? `<img class="lg" src="${img(h.logo)}" alt="">` : ''
  const logo2 = img(h.logo2) ? `<img class="lg" src="${img(h.logo2)}" alt="">` : ''
  const header = !hasH ? '' : lay === 'split'
    ? `<div class="hrow">${logo}<div class="sp"></div>${nameBlock}${logo2}</div>`
    : `<div class="hrow ${lay}">${logo}${nameBlock}${logo2}</div>`
  const L = { page: 'Page', of: 'of', printed: 'Printed', by: 'Printed by', ...(opt.labels || {}) }
  const byTxt = s.printedBy && opt.printedBy ? `${L.by}: ${opt.printedBy}` : '' // who printed (owner 17 Dec 2026), bottom left
  const printed = s.printDate ? `${L.printed}: ${opt.printedOn || printStamp(opt.lang)}` : ''
  const MB = s.pageNo || s.printDate || byTxt ? 7 : 0 // bottom page margin that holds page number and print date
  const cs = (t: string) => '"' + t.replace(/[\\"]/g, '\\$&').replace(/</g, '\\3C ').replace(/[\r\n]+/g, ' ') + '"'
  const mbox = 'font-family:Arial,sans-serif;font-size:7.5pt;color:#555;vertical-align:top;padding-top:1mm'
  const marginCss = !MB ? '' : `@page{margin:0 0 ${MB}mm 0;${s.pageNo ? `@bottom-center{content:${cs(L.page + ' ')} counter(page) ${cs(' ' + L.of + ' ')} counter(pages);${mbox}}` : ''}${byTxt ? `@bottom-left{content:${cs(byTxt)};${mbox};text-align:left;padding-left:14mm}` : ''}${printed ? `@bottom-right{content:${cs(printed)};${mbox};text-align:right;padding-right:14mm}` : ''}}`
  const screenStrip = !MB ? '' : `<div class="mbs"><span>${esc(byTxt)}</span><span>${s.pageNo ? esc(`${L.page} 1 ${L.of} ${opt.pages || 1}`) : ''}</span><span>${esc(printed)}</span></div>`
  const sig = st.show && st.caption ? `<link rel="stylesheet" href="${esc(sigFontsUrl([sigFont(st.font)]))}">` : ''
  const footer = !hasF ? '' : `<div class="frow"><div class="fc l">${lines(f.left)}</div><div class="fc c">${img(f.logo) ? `<img class="fl" src="${img(f.logo)}" alt="">` : ''}${lines(f.center)}</div><div class="fc r">${lines(f.right)}</div></div>`
  const wmOp = num(w.opacity, 0.08, 0.02, 0.6), wmAng = num(w.angle, 35, -90, 90), wmSize = num(w.size, 72, 16, 200)
  const wm = w.kind === 'text' && w.text ? `<div class="wm"><div style="transform:rotate(${-wmAng}deg);font-size:${wmSize}pt;color:${/^#[0-9a-fA-F]{3,8}$/.test(w.color || '') ? w.color : '#000'};opacity:${wmOp};font-weight:800;white-space:nowrap;letter-spacing:.06em">${esc(w.text)}</div></div>`
    : w.kind === 'image' && img(w.image) ? `<div class="wm"><img src="${img(w.image)}" alt="" style="width:${wmSize * 1.6}mm;max-width:90%;opacity:${wmOp};transform:rotate(${-wmAng}deg)"></div>` : ''
  const sSize = num(st.size, 38, 15, 90), sOp = num(st.opacity, 0.9, 0.1, 1), sRot = num(st.rotate, -8, -45, 45), sigOp = num(st.sigOpacity, 1, 0.1, 1)
  const stampImg = st.show && img(st.image) ? `<div class="stp"><img src="${img(st.image)}" alt="" style="width:${sSize}mm;opacity:${sOp};transform:rotate(${sRot}deg)">${st.caption ? `<div class="stc" style="opacity:${sigOp}">${esc(st.caption)}</div>` : ''}</div>` : ''
  const sPos = st.pos === 'left' ? 'flex-start' : st.pos === 'center' ? 'center' : 'flex-end'
  const stampEnd = stampImg && st.where !== 'every' ? `<div class="stend" style="justify-content:${sPos}">${stampImg}</div>` : ''
  const stampEvery = stampImg && st.where === 'every' ? `<div class="stev" style="justify-content:${sPos};bottom:${F + 2}mm">${stampImg}</div>` : ''
  const paper = `${s.paper === 'Letter' ? 'letter' : s.paper === 'Legal' ? 'legal' : s.paper} ${s.orient === 'landscape' ? 'landscape' : 'portrait'}`
  return `<!DOCTYPE html><html lang="${esc(opt.lang || 'en')}" dir="${s.dir === 'rtl' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(opt.title || 'Document')}</title>${sig}
<style>
@page{size:${paper};margin:0}
${marginCss}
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
@media screen{body{min-height:100vh}${MB ? `.ftr{bottom:${MB}mm}.stev{margin-bottom:${MB}mm}.mbs{position:fixed;left:0;right:0;bottom:0;height:${MB}mm;padding:1mm 14mm 0;box-sizing:border-box;display:flex;font:7.5pt Arial,sans-serif;color:#555;z-index:2}.mbs span{flex:1}.mbs span:nth-child(2){text-align:center}.mbs span:nth-child(3){text-align:right}` : ''}}
@media print{.mbs{display:none}}
</style></head><body>
${wm}${screenStrip}<div class="hdr">${header}</div><div class="ftr">${footer}</div>${stampEvery}
<table class="pg"><thead><tr><td></td></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody><tr><td><div class="doc">${opt.title ? `<h1 class="doc-title">${esc(opt.title)}</h1>` : ''}${opt.bodyHtml}</div>${stampEnd}</td></tr></tbody></table>
</body></html>`
}

/** Opens the document in a new tab and starts the browser's print dialog (choose "Save as PDF" for a PDF). */
export function printHtml(html: string): boolean {
  const w = window.open('', '_blank')
  if (!w) return false
  w.document.open(); w.document.write(html); w.document.close()
  const fire = () => { try { w.focus(); w.print() } catch { /* the user can still print from the tab */ } }
  let done = false
  const go = () => { if (done) return; done = true; const f = (w.document as any).fonts; if (f?.ready) Promise.race([f.ready, new Promise(r => setTimeout(r, 2500))]).then(() => setTimeout(fire, 100)); else fire() }
  const imgs = Array.from(w.document.images)
  let left = imgs.filter(i => !i.complete).length
  if (!left) setTimeout(go, 250)
  else imgs.forEach(i => { if (!i.complete) i.addEventListener('load', () => { if (--left === 0) setTimeout(go, 150) }); i.addEventListener('error', () => { if (--left === 0) setTimeout(go, 150) }) })
  return true
}

/** Name of the signed-in person (the real user, also while acting as someone else): users.full_name, else user name, else e-mail. */
export async function currentUserName(supabase: any): Promise<string> {
  try {
    const { data: a } = await supabase.auth.getUser()
    const u = a?.user
    if (!u) return ''
    const { data } = await supabase.from('users').select('full_name, username, email').eq('id', u.id).maybeSingle()
    return String(data?.full_name || data?.username || u.user_metadata?.full_name || data?.email || u.email || '').trim()
  } catch { return '' }
}

/** Reads the document settings of a company (default: the company the user works in now). */
export async function loadDocSettings(supabase: any, companyId?: string | null): Promise<DocSettings> {
  const { data, error } = await supabase.rpc('fn_doc_settings_get', { p_company: companyId || null })
  if (error || !data) return {}
  return ((data as any).settings || {}) as DocSettings
}

/** Any generated document: wraps the body in the company's header, footer, stamp and watermark and prints it. */
export async function printCompanyDocument(supabase: any, opt: { title?: string; bodyHtml: string; companyId?: string | null; docType?: string | null; printedBy?: string; labels?: { page?: string; of?: string; printed?: string; by?: string } }): Promise<boolean> {
  const by = opt.printedBy ?? await currentUserName(supabase)
  const all = await loadDocSettings(supabase, opt.companyId)
  const s = resolveDocSettings(all, opt.docType)
  const title = opt.title ?? (opt.docType ? (all.types?.[opt.docType]?.title || docTypeLabel(opt.docType, all).toUpperCase()) : undefined)
  return printHtml(renderDocument(s, { title, bodyHtml: opt.bodyHtml, lang: typeof document !== 'undefined' ? document.documentElement.lang : 'en', labels: opt.labels, printedBy: by }))
}
