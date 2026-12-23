'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { todayIso } from '@/shared/lib/format'
import { PAPER_MM, paperPx, renderDocument, SIG_FONTS, sigFontsUrl } from '../lib/doc-letterhead'
import { sampleHtml } from '../lib/docSample'
import type { DocDraft } from './useDocDraft'

/** Loads the fonts of the signatures once. */
function useSignatureFonts() {
  useEffect(() => {
    if (document.getElementById('byk-sig-fonts')) return
    const l = document.createElement('link')
    l.id = 'byk-sig-fonts'
    l.rel = 'stylesheet'
    l.href = sigFontsUrl(SIG_FONTS)
    document.head.appendChild(l)
  }, [])
}

/** The sample texts stand hidden on the page, where the app translates them. `tick` changes with every translation. */
function useSampleTexts(texts: string[]) {
  const sampleRef = useRef<HTMLDivElement>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const el = sampleRef.current
    if (!el) return
    const mo = new MutationObserver(() => setTick(t => t + 1))
    mo.observe(el, { subtree: true, characterData: true, childList: true })
    const t = setTimeout(() => setTick(x => x + 1), 600)
    return () => {
      mo.disconnect()
      clearTimeout(t)
    }
  }, [])
  const shown = (at: string) => sampleRef.current?.querySelector(at)?.textContent
  const tr = useCallback(
    (i: number) => (sampleRef.current?.querySelector(`[data-k="${i}"]`)?.textContent || texts[i]).trim(),
    [texts],
  )
  return { sampleRef, tick, tr, shown }
}

/** The width of the box around the preview. `key` changes when the box appears. */
function useBoxWidth(key: string | undefined) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [boxW, setBoxW] = useState(560)
  useEffect(() => {
    const el = boxRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth || 560))
    ro.observe(el)
    setBoxW(el.clientWidth || 560)
    return () => ro.disconnect()
  }, [key])
  return { boxRef, boxW }
}

/** The sample document as it will be printed with the settings on the screen. */
export function useDocPreview(d: DocDraft, texts: string[], organization: string | undefined, printedBy: string) {
  const { s, eff, v, cur, tcfg, tlist } = d
  useSignatureFonts()
  const { sampleRef, tick, tr, shown } = useSampleTexts(texts)
  const { boxRef, boxW } = useBoxWidth(organization)
  const [actual, setActual] = useState(false)
  const trType = (k: string) => (shown(`[data-t="${k}"]`) || tlist.find(t => t.key === k)?.label || '').trim()

  const lang = typeof document !== 'undefined' ? document.documentElement.lang || 'en' : 'en'
  const title = cur ? tcfg?.title || trType(cur).toLocaleUpperCase(lang) : tr(0)
  const { bodyHtml, labels } = useMemo(() => {
    void tick
    return {
      bodyHtml: sampleHtml(tr, todayIso()),
      labels: { page: tr(10), of: tr(11), printed: tr(12), by: tr(13) },
    }
  }, [tick, tr])
  const html = useMemo(
    () =>
      renderDocument(
        { ...eff, pageNo: s.pageNo, printDate: s.printDate ?? s.footer?.date, printedBy: s.printedBy },
        { title, bodyHtml, lang, labels, printedBy },
      ),
    [eff, s.pageNo, s.printDate, s.printedBy, s.footer?.date, title, bodyHtml, lang, labels, printedBy],
  )

  const [pw, ph] = paperPx(v.paper, v.orient)
  // one scale for every paper so sizes compare truly (A5 small, A3 big); the widest normal page (297 mm) fills the box
  const scale = actual ? 1 : Math.min(1, (boxW - 34) / paperPx('A4', 'landscape')[0])
  const [w, h] = PAPER_MM[v.paper] || PAPER_MM.A4
  const [mmW, mmH] = v.orient === 'landscape' ? [h, w] : [w, h]
  return { sampleRef, boxRef, trType, lang, html, pw, ph, actual, setActual, scale, mmW, mmH }
}
