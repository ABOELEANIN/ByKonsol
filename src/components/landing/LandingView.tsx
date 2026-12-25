'use client'

import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react'
import NextLink from 'next/link'
import { RTL, type Locale } from '@/infra/i18n/messages'
import type { LandingContent, Section, SectionOf, SectionType } from './content'
import { Cost, Faq, Studio } from './ExtraParts'
import { A, clone, type EditApi } from './LandingParts'
import { BykMark } from '@/shared/ui/BykMark'
import { CSS } from './landingStyle'
import { MapDemo } from './MapDemo'
import { preview } from './preview'
import { CtaSection } from './sections/CtaSection'
import { FeaturesSection } from './sections/FeaturesSection'
import { Field } from './sections/Field'
import { ModulesSection } from './sections/ModulesSection'
import { SectionRail } from './sections/SectionRail'
import { ZonesSection } from './sections/ZonesSection'
export type { EditApi } from './LandingParts'

/** The words of the menu that the website editor cannot change */
const MENU_WORDS = { menu: 'Menu', workspace: 'Workspace', cost: 'Cost calculator' }
export type MenuWords = typeof MENU_WORDS

type Change = (change: (page: LandingContent) => void) => void
type PartProps = { c: LandingContent; edit?: EditApi | null; up: Change }

/** The menu of a narrow page: opened with its button, closed by a choice, Escape or leaving it */
function useMenu() {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const onBlur = (e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !open) return
    setOpen(false)
    button.current?.focus()
  }
  // a click on a link, by mouse or keyboard, comes up to the menu around it
  const onClickCapture = (e: MouseEvent) => {
    if (e.target instanceof Element && e.target.closest('a')) setOpen(false)
  }
  return { open, toggle: () => setOpen(!open), button, around: { onBlur, onKeyDown, onClickCapture } }
}

function TopBar({ c, edit, up, words }: PartProps & { words: MenuWords }) {
  const menu = useMenu()
  const inMenu = c.sections.filter(s => s.show && s.navLabel.trim())
  return (
    <nav className="byk-nav" aria-label="Site" {...menu.around}>
      <NextLink href="/" className="byk-brand" onClick={edit ? e => e.preventDefault() : undefined}>
        <BykMark size={32} on="dark" />
        <Field
          className="byk-wordmark notranslate"
          hint="Brand name"
          of={c.brand}
          name="name"
          editor={{ edit, set: fn => up(n => fn(n.brand)) }}
        />
      </NextLink>
      <button
        ref={menu.button}
        type="button"
        className="menu-toggle"
        aria-label={words.menu}
        aria-expanded={menu.open}
        onClick={menu.toggle}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M3 5H21M3 12H21M3 19H21" />
        </svg>
      </button>
      <div className="nav-links">
        <a href="#studio" className="nav-link">
          {words.workspace}
        </a>
        {inMenu.map(s => (
          <a key={s.id} href={`#${s.id}`} className="nav-link">
            {s.navLabel}
          </a>
        ))}
        <a href="#cost" className="nav-link">
          {words.cost}
        </a>
        <A
          className="nav-login"
          link={c.nav.login}
          edit={edit}
          get={x => x.nav.login}
          put={(x, l) => ({ ...x, nav: { ...x.nav, login: l } })}
        />
        <A
          className="nav-cta"
          link={c.nav.cta}
          edit={edit}
          get={x => x.nav.cta}
          put={(x, l) => ({ ...x, nav: { ...x.nav, cta: l } })}
        />
      </div>
    </nav>
  )
}

function Hero({ c, edit, up }: PartProps) {
  const hero = { of: c.hero, editor: { edit, set: (fn: (x: LandingContent['hero']) => void) => up(n => fn(n.hero)) } }
  return (
    <header className="hero">
      <div className="hero-grid" aria-hidden="true" />
      <div className="hero-glow" aria-hidden="true" />
      <div className="hero-copy">
        <Field as="p" className="hero-eyebrow" hint="Small line above the headline" name="eyebrow" {...hero} />
        <h1 className="hero-title">
          <Field className="hero-title-gradient" hint="Headline, first line" name="title1" {...hero} />{' '}
          <Field hint="Headline, second line" name="title2" {...hero} />
        </h1>
        <Field as="p" className="hero-sub" multiline hint="Introduction" name="sub" {...hero} />
        <div className="hero-actions">
          <A
            className="btn-primary"
            link={c.hero.primary}
            edit={edit}
            get={x => x.hero.primary}
            put={(x, l) => ({ ...x, hero: { ...x.hero, primary: l } })}
          />
          <A
            className="btn-ghost"
            link={c.hero.secondary}
            edit={edit}
            get={x => x.hero.secondary}
            put={(x, l) => ({ ...x, hero: { ...x.hero, secondary: l } })}
          />
        </div>
        {c.sections.some(s => s.show && s.id === 'cdz') && (
          <a href="#cdz" className="v6-link">
            {preview.link}
          </a>
        )}
      </div>
      <MapDemo />
    </header>
  )
}

const CLASS: Record<SectionType, string> = {
  modules: 'modules-section',
  zones: 'cdz-section',
  features: 'features-section',
  cta: 'cta-section',
}

type BodyProps = { s: Section; si: number; edit?: EditApi | null; up: Change; accent: string; topics: string[] }

function SectionBody({ s, si, edit, up, accent, topics }: BodyProps) {
  /** A section keeps its place and its type while its texts are changed */
  const props = <K extends SectionType>(section: SectionOf<K>) => ({
    ...{ s: section, si, accent },
    editor: { edit, set: (fn: (x: SectionOf<K>) => void) => up(n => fn(n.sections[si] as SectionOf<K>)) },
  })
  if (s.type === 'modules') return <ModulesSection {...props<'modules'>(s)} />
  if (s.type === 'zones') return <ZonesSection {...props<'zones'>(s)} />
  if (s.type === 'features') return <FeaturesSection {...props<'features'>(s)} />
  return <CtaSection {...props<'cta'>(s)} topics={topics} />
}

function HiddenSection({ title, onShow }: { title: string; onShow: () => void }) {
  return (
    <div className="lv-hidden">
      <span>Hidden section: {title}</span>
      <button type="button" onClick={onShow}>
        Show on page
      </button>
    </div>
  )
}

function Footer({ c, edit, up }: PartProps) {
  return (
    <footer className="footer">
      <div className="footer-brand">
        <BykMark size={28} on="dark" />
        <div>
          <div className="footer-name notranslate">By{c.brand.name}</div>
          <Field
            as="div"
            className="footer-tagline"
            hint="Tagline"
            of={c.brand}
            name="tagline"
            editor={{ edit, set: fn => up(n => fn(n.brand)) }}
          />
        </div>
      </div>
      <Field
        as="div"
        className="footer-copy"
        hint="Footer note"
        of={c.footer}
        name="note"
        editor={{ edit, set: fn => up(n => fn(n.footer)) }}
      />
    </footer>
  )
}

/** How far the page is read, as the length of the line at its top */
function ReadingLine() {
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const update = () => {
      const height = document.documentElement.scrollHeight - window.innerHeight
      const read = height > 0 ? Math.min(1, Math.max(0, window.scrollY / height)) : 0
      bar.current?.style.setProperty('--read', String(read))
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])
  return <div ref={bar} className="gradient-bar" />
}

/** The sections, with the cost example before the platform and the questions before the closing words */
function Sections({ c, edit, up }: PartProps) {
  const first = (types: SectionType[]) => c.sections.findIndex(s => s.show && types.includes(s.type))
  const costAt = first(['features', 'cta'])
  const faqAt = first(['cta'])
  const extra = { x: c.extras, edit, up }
  const show = (si: number) =>
    up(n => {
      n.sections[si].show = true
    })
  return (
    <>
      {c.sections.map((s, si) => {
        if (!s.show) return edit ? <HiddenSection key={s.id} title={s.title} onShow={() => show(si)} /> : null
        return (
          <Fragment key={s.id}>
            {si === costAt && <Cost {...extra} />}
            {si === faqAt && <Faq {...extra} />}
            <section id={s.id} className={`lv-sec ${CLASS[s.type]}`}>
              {edit && <SectionRail s={s} si={si} count={c.sections.length} up={up} />}
              <SectionBody s={s} si={si} edit={edit} up={up} accent={c.theme.a1} topics={c.extras.topics} />
            </section>
          </Fragment>
        )
      })}
      {costAt < 0 && <Cost {...extra} />}
      {faqAt < 0 && <Faq {...extra} />}
    </>
  )
}

type ViewProps = { c: LandingContent; edit?: EditApi | null; locale?: Locale; words?: MenuWords }

/** The public start page; with `edit` every text, button and card is changed in place */
export default function LandingView({ c, edit, locale, words = MENU_WORDS }: ViewProps) {
  const up: Change = change =>
    edit?.set(cur => {
      const n = clone(cur)
      change(n)
      return n
    })
  const vars = { '--bg': c.theme.bg, '--a1': c.theme.a1, '--a2': c.theme.a2, '--a3': c.theme.a3 } as CSSProperties
  return (
    <div
      dir={locale && (RTL.includes(locale) ? 'rtl' : 'ltr')}
      className={`byk-land${edit ? ' is-editing' : ''}`}
      style={vars}
    >
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <ReadingLine />
      <TopBar c={c} edit={edit} up={up} words={words} />
      <Hero c={c} edit={edit} up={up} />
      <Studio x={c.extras} edit={edit} up={up} />
      <Sections c={c} edit={edit} up={up} />
      <Footer c={c} edit={edit} up={up} />
    </div>
  )
}
