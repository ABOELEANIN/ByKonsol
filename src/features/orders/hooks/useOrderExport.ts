'use client'
import { errorText } from '@/shared/lib/format'
import { exportRowsOf, type Lists } from '../lib/importRules'
import { ordersToCsv } from '../lib/ordersBulk'
import { saveBlob } from '@/shared/lib/download'
import { KIND_LABEL, buildOrderWorkbook, type OrderKind } from '../lib/ordersExcel'
import { today, type Order } from '../lib/ordersShared'
import type { Flash } from './useOrderList'

/** The empty Excel form, and the orders of the screen as Excel or CSV */
export function useOrderExport({
  kind,
  company,
  companyLabel,
  flash,
  incoterms,
  uoms,
  shown,
}: Omit<Lists, 'parties'> & {
  kind: OrderKind
  company: string
  companyLabel: (id: string) => string
  flash: Flash
  shown: Order[]
}) {
  const L = KIND_LABEL[kind]
  async function downloadForm() {
    try {
      saveBlob(
        await buildOrderWorkbook(
          kind,
          incoterms.map(i => i.code),
          uoms.map(u => u.code),
        ),
        `${L.file}_Form.xlsx`,
      )
    } catch (e) {
      flash(`Could not build the form: ${errorText(e)}`, false)
    }
  }
  async function exportShown(format: 'xlsx' | 'csv') {
    try {
      const name = `${L.file}${company ? `_${companyLabel(company).replace(/\W+/g, '_')}` : ''}_${today()}`
      if (format === 'csv') saveBlob(ordersToCsv(kind, exportRowsOf(shown)), `${name}.csv`)
      else
        saveBlob(
          await buildOrderWorkbook(
            kind,
            incoterms.map(i => i.code),
            uoms.map(u => u.code),
            exportRowsOf(shown),
          ),
          `${name}.xlsx`,
        )
    } catch (e) {
      flash(`Could not export: ${errorText(e)}`, false)
    }
  }
  return { downloadForm, exportShown }
}
