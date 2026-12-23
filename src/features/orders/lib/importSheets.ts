// Reads the spreadsheet of an order upload in the browser.
import { cellText, loadExcel } from '@/shared/lib/excel'

/** Is this .xlsx the portal's own form (Header and Detail tabs)? Reads only the sheet list. */
export async function isFormXlsx(f: File) {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(await f.arrayBuffer())
  const xml = (await zip.file('xl/workbook.xml')?.async('string')) || ''
  const names = Array.from(xml.matchAll(/<sheet [^>]*name="([^"]+)"/g)).map(m => m[1].trim().toLowerCase())
  return names.includes('header') && names.includes('detail')
}

/** The rows of the largest sheet, as text */
export async function sheetRows(f: File): Promise<string[][]> {
  const ExcelJS = await loadExcel()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await f.arrayBuffer())
  const ws = wb.worksheets.reduce((a, b) => (b.rowCount * b.columnCount > a.rowCount * a.columnCount ? b : a))
  const rows: string[][] = []
  ws.eachRow({ includeEmpty: false }, row => {
    const out: string[] = []
    row.eachCell({ includeEmpty: true }, (c, i) => {
      out[i - 1] = cellText(c.value)
    })
    rows.push(Array.from(out, x => (x ?? '').trim()))
  })
  return rows
}
