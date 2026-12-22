// A new organization needs its tax ID, or a clear answer that it has none, so that nobody skips the question by accident.
const MIN_LENGTH = 5

export type TaxAnswer = { tax: string; none: boolean }

/** Letters and digits only: "123-456-789" and "123456789" are the same number. */
export const taxCharacters = (tax: string) => tax.replace(/[^0-9A-Za-z]/g, '')

export const taxAnswered = ({ tax, none }: TaxAnswer) => none || taxCharacters(tax).length >= MIN_LENGTH
