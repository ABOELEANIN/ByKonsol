type Typed = number | string | null | undefined
/** The price of one unit from the value of a line, as numbers come from the database or a form; null without a quantity */
export const unitPrice = (value: Typed, quantity: Typed) => {
  const all = value == null || value === '' ? NaN : Number(value)
  const each = all / Number(quantity || NaN)
  return Number.isFinite(each) ? each : null
}
