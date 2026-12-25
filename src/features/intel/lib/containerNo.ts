/** The value of each letter in the check digit of ISO 6346: 10 for A and up, without 11, 22 and 33. */
const VALUES = [10, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 34, 35, 36, 37, 38]

/** A container number as it is written on the box, without spaces and signs. */
export const containerNo = (typed: string) => typed.toUpperCase().replace(/[^A-Z0-9]/g, '')

/** Four letters, six digits and the right check digit (ISO 6346), so a typing mistake is found before it costs. */
export function isContainerNo(no: string) {
  if (!/^[A-Z]{3}[UJZ]\d{7}$/.test(no)) return false
  const sum = [...no.slice(0, 10)].reduce(
    (total, sign, i) => total + (i < 4 ? VALUES[sign.charCodeAt(0) - 65] : Number(sign)) * 2 ** i,
    0,
  )
  return (sum % 11) % 10 === Number(no[10])
}
