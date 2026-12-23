// ExcelJS in the browser: the browser build is loaded on first use, typed with the package's own types.
import type * as ExcelJS from 'exceljs'

type ExcelNS = typeof ExcelJS
export type { Workbook, Worksheet } from 'exceljs'

/** Loads the browser build of ExcelJS (it avoids Node-only modules). */
export async function loadExcel(): Promise<ExcelNS> {
  const mod = (await import('exceljs/dist/exceljs.min.js')) as ExcelNS & { default?: ExcelNS }
  return mod.default || mod
}

/** Plain text of a rich-text cell value. */
export const richText = (v: unknown): string =>
  Array.isArray(v) ? v.map(t => String((t as { text?: unknown }).text ?? '')).join('') : ''
