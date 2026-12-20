'use client'
import { createContext, useCallback, useContext, type ReactNode } from 'react'
import { translate, type Locale, RTL } from './messages'
import AutoTranslate from './AutoTranslate'

const Ctx = createContext<Locale>('en')

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
return <Ctx.Provider value={locale}>{children}<AutoTranslate locale={locale} /></Ctx.Provider>
}

export function useLocale() { return useContext(Ctx) }

/** t('English text', {vars}) → the text in the viewer's language, English when no translation exists */
export function useT() {
const locale = useContext(Ctx)
return useCallback((key: string, vars?: Record<string, string | number>) => translate(locale, key, vars), [locale])
}

export const isRtlLocale = (l: Locale) => RTL.includes(l)
