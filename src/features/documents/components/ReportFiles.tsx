import { saveBlob } from '@/shared/lib/download'
import { Btn } from '@/shared/ui/kit'
import { printReport, type ReportPart } from '../lib/printReport'
import { reportFile } from '../lib/reportFile'

type Props = {
  title: string
  parts: ReportPart[]
  /** The name of the Excel file, without its language and ending */
  file: string
  flash: (msg: string, ok?: boolean) => void
}
/** A report on paper and as an Excel file, each in Arabic and in English, whatever the screen speaks */
export function ReportFiles({ title, parts, file, flash }: Props) {
  const print = (language: 'ar' | 'en') => void printReport({ title, parts, language }, flash)
  const excel = async (language: 'ar' | 'en') =>
    saveBlob(await reportFile(title, parts, language), `${file}-${language}.xlsx`)
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <Btn small onClick={() => print('ar')}>
        PDF IN ARABIC
      </Btn>
      <Btn small onClick={() => print('en')}>
        PDF IN ENGLISH
      </Btn>
      <Btn small variant="ghost" onClick={() => void excel('ar')}>
        EXCEL IN ARABIC
      </Btn>
      <Btn small variant="ghost" onClick={() => void excel('en')}>
        EXCEL IN ENGLISH
      </Btn>
    </div>
  )
}
