export const countryName = (code: string, locale: string) =>
  new Intl.DisplayNames([locale, 'en'], { type: 'region' }).of(code) ?? code
