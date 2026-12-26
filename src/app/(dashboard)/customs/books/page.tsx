import { WorkPage } from '@/features/access/workPage'
import { BooksClient } from '@/features/books'

export const dynamic = 'force-dynamic'

// CHECK AGAINST THE BOOKS: every amount of a settlement beside the books, and exchange differences under a rule of Finance.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function BooksPage() {
  return (
    <WorkPage page="/customs/books">
      <BooksClient />
    </WorkPage>
  )
}
