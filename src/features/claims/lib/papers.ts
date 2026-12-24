// The papers that are kept with a claim, and the words of their kinds.
type Opt = { value: string; label: string }

export type Paper = {
  id: number
  kind: string
  file_name: string
  storage_path: string
  size_bytes: number | null
  added_on: string
  by: string | null
  removed_why: string | null
}

export const PAPER_KINDS: Opt[] = [
  { value: 'APPLICATION', label: 'Application' },
  { value: 'IMPORT', label: 'Import declaration' },
  { value: 'RECEIPT', label: 'Customs receipt' },
  { value: 'EXPORT', label: 'Export declaration' },
  { value: 'EXIT', label: 'Proof of exit' },
  { value: 'INVOICE', label: 'Commercial invoice' },
  { value: 'TRANSPORT', label: 'Transport document' },
  { value: 'ORIGIN', label: 'Certificate of origin' },
  { value: 'CONSUMPTION', label: 'Materials used' },
  { value: 'CHECK', label: 'Check of the goods by customs' },
  { value: 'LETTER', label: 'Letter of the authority' },
  { value: 'BANK', label: 'Bank receipt' },
  { value: 'OTHER', label: 'Other' },
]

/** What the storage takes (bucket documents), and its largest file */
export const PAPER_FILES = '.pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx'
const LARGEST = 50 * 1024 * 1024

export function fileProblem(file: Pick<File, 'name' | 'size'>): string | null {
  const ending = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
  if (!PAPER_FILES.split(',').includes(ending)) return 'Choose a PDF, a picture, or a Word or Excel file'
  return file.size > LARGEST ? 'The file is over 50 MB' : null
}

/** Its own name each time: a file in the storage is never written over */
export const paperPath = (organization: string, claim: string, name: string, at = Date.now()) =>
  `${organization}/claims/${claim}/${at}_${name.replace(/[^A-Za-z0-9._-]/g, '_')}`

export const sizeOf = (bytes: number | null) =>
  bytes === null
    ? ''
    : bytes < 1024 * 1024
      ? `${Math.max(1, Math.round(bytes / 1024))} KB`
      : `${(bytes / 1024 / 1024).toFixed(1)} MB`
