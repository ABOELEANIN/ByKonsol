// Values placed into <style> text must not be able to close the rule or the tag (ASVS V1, CWE-79).
// Colours come from admin-edited website settings, so only plain colour forms are let through.

const COLOR = /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla)\([\d\s.,%/]+\)|[a-z]{3,20})$/i

/** A CSS colour, or `fallback` when the value is anything else. */
export const cssColor = (v: unknown, fallback: string) => {
  const s = String(v ?? '').trim()
  return COLOR.test(s) ? s : fallback
}

/** A finite number for CSS (px, order ...), or `fallback`. */
export const cssNum = (v: unknown, fallback: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}
