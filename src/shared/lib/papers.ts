// Papers that are kept with a record of customs: the file is in the storage bucket documents, its row in the database.
export type Paper = {
  id: number
  kind: string
  file_name: string
  storage_path: string
  size_bytes: number | null
  added_on: string
  by: string | null
  removed_why: string | null
  /** First, second, third version of the same paper */
  version?: number
  /** A newer version took its place; this one stays to read */
  replaced?: boolean
}

/** What the storage takes (bucket documents), and its largest file */
export const PAPER_FILES = '.pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx'
const LARGEST = 50 * 1024 * 1024

export function fileProblem(file: Pick<File, 'name' | 'size'>): string | null {
  const ending = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
  if (!PAPER_FILES.split(',').includes(ending)) return 'Choose a PDF, a picture, or a Word or Excel file'
  return file.size > LARGEST ? 'The file is over 50 MB' : null
}

/** Its own name each time: a file in the storage is never written over */
export const paperPath = (
  organization: string,
  folder: 'claims' | 'papers',
  of: string,
  name: string,
  at = Date.now(),
) => `${organization}/${folder}/${of}/${at}_${name.replace(/[^A-Za-z0-9._-]/g, '_')}`

export const sizeOf = (bytes: number | null) =>
  bytes === null
    ? ''
    : bytes < 1024 * 1024
      ? `${Math.max(1, Math.round(bytes / 1024))} KB`
      : `${(bytes / 1024 / 1024).toFixed(1)} MB`
