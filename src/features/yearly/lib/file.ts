import { speaker } from '@/infra/i18n/speaker'
import { cellOf, type ReportPart } from '@/features/documents/print'
import { loadExcel } from '@/shared/lib/excel'

/** What Excel does not take in the name of a sheet, and its longest name */
const sheetName = (nr: number, title: string) => `${nr} ${title.replace(/[\\/*?:[\]]/g, ' ')}`.slice(0, 31)

/** The report as an Excel file: one sheet for each part, numbers as numbers, read from the right in Arabic */
export async function reportFile(title: string, parts: ReportPart[], language: 'ar' | 'en'): Promise<Blob> {
  const [ExcelJS, say] = await Promise.all([loadExcel(), speaker(language)])
  const book = new ExcelJS.Workbook()
  parts.forEach((p, i) => {
    const sheet = book.addWorksheet(sheetName(i + 1, say(p.title)), {
      views: [{ state: 'frozen', ySplit: 3, rightToLeft: language === 'ar' }],
    })
    sheet.addRow([say(title)]).font = { bold: true, size: 14 }
    sheet.addRow([say(p.title)]).font = { bold: true }
    const heads = sheet.addRow(p.heads.map(say))
    heads.font = { bold: true }
    heads.alignment = { wrapText: true, vertical: 'middle' }
    for (const row of p.rows) sheet.addRow(row.map(v => cellOf(v, say)))
    p.heads.forEach((_, c) => (sheet.getColumn(c + 1).width = 20))
  })
  return new Blob([await book.xlsx.writeBuffer()], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}
