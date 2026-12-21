import { notFound } from 'next/navigation'
import { ReportsClient } from '@/features/reports'
import { REPORT_VIEWS } from '@/features/reports'

export default async function ReportPage(props: { params: Promise<{ view: string }> }) {
  const params = await props.params
  if (!REPORT_VIEWS.some(v => v.key === params.view)) notFound()
  return <ReportsClient view={params.view} />
}
