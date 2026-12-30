// What a card shows, as plain HTML for the paper: tables and texts in the language of the screen, without colours and buttons, with the registered names.
import { withoutAreas } from '@/infra/i18n/partnerAreas'
import { esc } from './doc-letterhead'

const LEFT_OUT = 'button,input,select,textarea,svg,script,style,[hidden],[data-no-print]'
const KEPT = new Set(['TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'DIV', 'P', 'UL', 'LI', 'SPAN', 'BR'])

function tag(el: HTMLElement): string {
  if (el.tagName === 'TABLE') return 'table style="margin-bottom:14px"'
  const end = /^(end|right)$/.test(el.style.textAlign) ? ' style="text-align:end;white-space:nowrap"' : ''
  const span = Number(el.getAttribute('colspan'))
  return `${el.tagName.toLowerCase()}${span > 1 ? ` colspan="${span}"` : ''}${end}`
}

/** Only the texts and the tables; every text is escaped, and nothing else of the page comes along */
export function paperHtml(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return esc(withoutAreas(node.nodeValue ?? ''))
  if (!(node instanceof HTMLElement) || node.matches(LEFT_OUT)) return ''
  const inside = [...node.childNodes].map(paperHtml).join('')
  if (!KEPT.has(node.tagName)) return inside
  if (node.tagName === 'BR') return '<br>'
  return inside.trim() || node.tagName === 'TD' ? `<${tag(node)}>${inside}</${node.tagName.toLowerCase()}>` : ''
}
