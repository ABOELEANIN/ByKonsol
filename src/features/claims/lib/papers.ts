// The words of the papers that are kept with a claim.
type Opt = { value: string; label: string }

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
