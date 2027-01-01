import { redirect } from '@/infra/http/open'

export default function ReportsIndex() {
  redirect('/reports/overview')
}
