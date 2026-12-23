'use client'

import type { CSSProperties } from 'react'
import NextLink from 'next/link'
import type { LandingContent, Section, SectionOf, SectionType } from './content'
import { A, clone, CSS, Mark, type EditApi } from './LandingParts'
import { CtaSection } from './sections/CtaSection'
import { FeaturesSection } from './sections/FeaturesSection'
import { Field } from './sections/Field'
import { ModulesSection } from './sections/ModulesSection'
import { SectionRail } from './sections/SectionRail'
import { ZonesSection } from './sections/ZonesSection'
export type { EditApi } from './LandingParts'

type Change = (change: (page: LandingContent) => void) => void
type PartProps = { c: LandingContent; edit?: EditApi | null; up: Change }

function TopBar({ c, edit, up }: PartProps) {
  const inMenu = c.sections.filter(s => s.show && s.navLabel.trim())
  return (
    <nav className="byk-nav" aria-label="Site">
      <NextLink
        href="/"
        className="byk-brand"
        aria-label={`${c.brand.name} home`}
        onClick={edit ? e => e.preventDefault() : undefined}
      >
        <Mark size={32} id="lvg1" />
        <Field
          className="byk-wordmark notranslate"
          hint="Brand name"
          of={c.brand}
          name="name"
          editor={{ edit, set: fn => up(n => fn(n.brand)) }}
        />
      </NextLink>
      <div className="nav-links">
        {inMenu.map(s => (
          <a key={s.id} href={`#${s.id}`} className="nav-link">
            {s.navLabel}
          </a>
        ))}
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
      <Field as="p" className="hero-eyebrow" hint="Small line above the headline" name="eyebrow" {...hero} />
      <h1 className="hero-title">
        <Field className="hero-title-gradient" hint="Headline, first line" name="title1" {...hero} />
        <br />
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
    </header>
  )
}

const CLASS: Record<SectionType, string> = {
  modules: 'modules-section',
  zones: 'cdz-section',
  features: 'features-section',
  cta: 'cta-section',
}

type BodyProps = { s: Section; si: number; edit?: EditApi | null; up: Change; accent: string }

function SectionBody({ s, si, edit, up, accent }: BodyProps) {
  /** A section keeps its place and its type while its texts are changed */
  const props = <K extends SectionType>(section: SectionOf<K>) => ({
    ...{ s: section, si, accent },
    editor: { edit, set: (fn: (x: SectionOf<K>) => void) => up(n => fn(n.sections[si] as SectionOf<K>)) },
  })
  if (s.type === 'modules') return <ModulesSection {...props<'modules'>(s)} />
  if (s.type === 'zones') return <ZonesSection {...props<'zones'>(s)} />
  if (s.type === 'features') return <FeaturesSection {...props<'features'>(s)} />
  return <CtaSection {...props<'cta'>(s)} />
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
        <Mark size={28} id="lvg2" />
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

/** The public start page; with `edit` every text, button and card is changed in place */
export default function LandingView({ c, edit }: { c: LandingContent; edit?: EditApi | null }) {
  const up: Change = change =>
    edit?.set(cur => {
      const n = clone(cur)
      change(n)
      return n
    })
  const show = (si: number) =>
    up(n => {
      n.sections[si].show = true
    })
  const vars = { '--bg': c.theme.bg, '--a1': c.theme.a1, '--a2': c.theme.a2, '--a3': c.theme.a3 } as CSSProperties
  return (
    <div className={`byk-land${edit ? ' is-editing' : ''}`} style={vars}>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="gradient-bar" />
      <TopBar c={c} edit={edit} up={up} />
      <Hero c={c} edit={edit} up={up} />
      {c.sections.map((s, si) => {
        if (!s.show) return edit ? <HiddenSection key={s.id} title={s.title} onShow={() => show(si)} /> : null
        return (
          <section key={s.id} id={s.id} className={`lv-sec ${CLASS[s.type]}`}>
            {edit && <SectionRail s={s} si={si} count={c.sections.length} up={up} />}
            <SectionBody s={s} si={si} edit={edit} up={up} accent={c.theme.a1} />
          </section>
        )
      })}
      <Footer c={c} edit={edit} up={up} />
    </div>
  )
}
