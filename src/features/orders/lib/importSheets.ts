// Reads the spreadsheet of an order upload in the browser.

/** Is this .xlsx the portal's own form (Header and Detail tabs)? Reads only the sheet list. */
export async function isFormXlsx(f: File) {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(await f.arrayBuffer())
  const xml = (await zip.file('xl/workbook.xml')?.async('string')) || ''
  const names = Array.from(xml.matchAll(/<sheet [^>]*name="([^"]+)"/g)).map(m => m[1].trim().toLowerCase())
  return names.includes('header') && names.includes('detail')
}
