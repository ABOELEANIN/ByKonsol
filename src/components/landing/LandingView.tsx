'use client'

import { AppIcon } from '@/shared/ui/PageIcon'
import { WEBSITE_ICONS } from '@/shared/ui/iconMap'
import { LandingContent, Section, newId, IconName, type CtaSection, type EditableSection, editable } from './content'
import { CSSProperties } from 'react'
import NextLink from 'next/link'
import { clone, CSS, Mark, T, A, ItemTools } from './LandingParts'
import type { EditApi } from './LandingParts'
export type { EditApi } from './LandingParts'

/* ───────────────────────── page ───────────────────────── */

export default function LandingView({ c, edit }: { c: LandingContent; edit?: EditApi | null }) {
  const up = (fn: (n: LandingContent) => void) =>
    edit?.set(cur => {
      const n = clone(cur)
      fn(n)
      return n
    })
  const navSections = c.sections.filter(s => s.show && s.navLabel.trim())
  const vars = { '--bg': c.theme.bg, '--a1': c.theme.a1, '--a2': c.theme.a2, '--a3': c.theme.a3 } as CSSProperties

  const sectionRail = (s: Section, si: number) =>
    edit && (
      <div className="lv-rail" role="toolbar" aria-label={`Section tools: ${s.title}`}>
        <button
          type="button"
          aria-label="Move section up"
          disabled={si === 0}
          onClick={() =>
            up(n => {
              const [x] = n.sections.splice(si, 1)
              n.sections.splice(si - 1, 0, x)
            })
          }
        >
          ↑
        </button>
        <button
          type="button"
          aria-label="Move section down"
          disabled={si === c.sections.length - 1}
          onClick={() =>
            up(n => {
              const [x] = n.sections.splice(si, 1)
              n.sections.splice(si + 1, 0, x)
            })
          }
        >
          ↓
        </button>
        <button
          type="button"
          onClick={() =>
            up(n => {
              n.sections[si].show = !n.sections[si].show
            })
          }
        >
          {s.show ? 'Hide' : 'Show'}
        </button>
        <label className="lv-navlabel">
          In menu as
          <input
            value={s.navLabel}
            placeholder="not in menu"
            onChange={e => {
              const v = e.target.value
              up(n => {
                n.sections[si].navLabel = v
              })
            }}
          />
        </label>
        <button
          type="button"
          className="lv-danger"
          onClick={() => {
            if (window.confirm('Remove this whole section from the page?'))
              up(n => {
                n.sections.splice(si, 1)
              })
          }}
        >
          Remove
        </button>
      </div>
    )

  return (
    <div className={`byk-land${edit ? ' is-editing' : ''}`} style={vars}>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="gradient-bar" />

      <nav className="byk-nav" aria-label="Site">
        <NextLink
          href="/"
          className="byk-brand"
          aria-label={`${c.brand.name} home`}
          onClick={edit ? e => e.preventDefault() : undefined}
        >
          <Mark size={32} id="lvg1" />
          <T
            as="span"
            className="byk-wordmark notranslate"
            v={c.brand.name}
            edit={edit}
            hint="Brand name"
            on={v =>
              up(n => {
                n.brand.name = v
              })
            }
          />
        </NextLink>
        <div className="nav-links">
          {navSections.map(s => (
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

      <header className="hero">
        <div className="hero-grid" aria-hidden="true" />
        <div className="hero-glow" aria-hidden="true" />
        <T
          as="p"
          className="hero-eyebrow"
          v={c.hero.eyebrow}
          edit={edit}
          hint="Small line above the headline"
          on={v =>
            up(n => {
              n.hero.eyebrow = v
            })
          }
        />
        <h1 className="hero-title">
          <T
            className="hero-title-gradient"
            v={c.hero.title1}
            edit={edit}
            hint="Headline, first line"
            on={v =>
              up(n => {
                n.hero.title1 = v
              })
            }
          />
          <br />
          <T
            v={c.hero.title2}
            edit={edit}
            hint="Headline, second line"
            on={v =>
              up(n => {
                n.hero.title2 = v
              })
            }
          />
        </h1>
        <T
          as="p"
          className="hero-sub"
          multiline
          v={c.hero.sub}
          edit={edit}
          hint="Introduction"
          on={v =>
            up(n => {
              n.hero.sub = v
            })
          }
        />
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

      {c.sections.map((s, si) => {
        if (!s.show)
          return edit ? (
            <div key={s.id} className="lv-hidden">
              <span>Hidden section: {s.title}</span>
              <button
                type="button"
                onClick={() =>
                  up(n => {
                    n.sections[si].show = true
                  })
                }
              >
                Show on page
              </button>
            </div>
          ) : null
        const set = (fn: (sec: EditableSection) => void) => up(n => fn(editable(n.sections[si])))

        if (s.type === 'modules')
          return (
            <section key={s.id} id={s.id} className="lv-sec modules-section">
              {sectionRail(s, si)}
              <T
                as="p"
                className="section-label"
                v={s.label}
                edit={edit}
                hint="Section label"
                on={v =>
                  set(x => {
                    x.label = v
                  })
                }
              />
              <T
                as="h2"
                className="section-title"
                v={s.title}
                edit={edit}
                hint="Section title"
                on={v =>
                  set(x => {
                    x.title = v
                  })
                }
              />
              <div className="modules-grid">
                {s.items.map((m, i) => (
                  <article key={m.id} className="module-card" style={{ '--c': m.color } as CSSProperties}>
                    {edit && (
                      <ItemTools
                        edit={edit}
                        si={si}
                        idx={i}
                        count={s.items.length}
                        color={m.color}
                        onRemoveLabel="Remove card"
                      />
                    )}
                    <T
                      as="div"
                      className="module-code"
                      v={m.code}
                      edit={edit}
                      hint="Card code"
                      on={v =>
                        set(x => {
                          x.items[i].code = v
                        })
                      }
                    />
                    <T
                      as="h3"
                      className="module-name"
                      v={m.name}
                      edit={edit}
                      hint="Card title"
                      on={v =>
                        set(x => {
                          x.items[i].name = v
                        })
                      }
                    />
                    <T
                      as="p"
                      className="module-desc"
                      multiline
                      v={m.desc}
                      edit={edit}
                      hint="Card text"
                      on={v =>
                        set(x => {
                          x.items[i].desc = v
                        })
                      }
                    />
                    <ul className="module-features">
                      {m.features.map((f, fi) => (
                        <li key={fi} className="module-feature">
                          <span className="feature-dot" />
                          <T
                            v={f}
                            edit={edit}
                            hint="Point"
                            on={v =>
                              set(x => {
                                if (v) (x.items[i].features ??= [])[fi] = v
                                else (x.items[i].features ??= []).splice(fi, 1)
                              })
                            }
                          />
                        </li>
                      ))}
                      {edit && (
                        <li>
                          <button
                            type="button"
                            className="lv-add-inline"
                            onClick={() =>
                              set(x => {
                                ;(x.items[i].features ??= []).push('New point')
                              })
                            }
                          >
                            + Add point
                          </button>
                        </li>
                      )}
                    </ul>
                  </article>
                ))}
                {edit && (
                  <button
                    type="button"
                    className="lv-add-card"
                    onClick={() =>
                      set(x => {
                        x.items.push({
                          id: newId('m'),
                          code: 'CODE · NAME',
                          name: 'New card',
                          desc: 'Describe what this does for the customer.',
                          color: c.theme.a1,
                          features: ['First point'],
                        })
                      })
                    }
                  >
                    + Add card
                  </button>
                )}
              </div>
            </section>
          )

        if (s.type === 'zones')
          return (
            <section key={s.id} id={s.id} className="lv-sec cdz-section">
              {sectionRail(s, si)}
              <div className="cdz-inner">
                <T
                  as="p"
                  className="section-label"
                  v={s.label}
                  edit={edit}
                  hint="Section label"
                  on={v =>
                    set(x => {
                      x.label = v
                    })
                  }
                />
                <T
                  as="h2"
                  className="section-title"
                  v={s.title}
                  edit={edit}
                  hint="Section title"
                  on={v =>
                    set(x => {
                      x.title = v
                    })
                  }
                />
                <T
                  as="p"
                  className="cdz-sub"
                  multiline
                  v={s.sub}
                  edit={edit}
                  hint="Section introduction"
                  on={v =>
                    set(x => {
                      x.sub = v
                    })
                  }
                />
                <div className="cdz-grid">
                  {s.items.map((z, i) => (
                    <div key={z.id} className="cdz-card">
                      {edit && (
                        <ItemTools
                          edit={edit}
                          si={si}
                          idx={i}
                          count={s.items.length}
                          color={z.color}
                          onRemoveLabel="Remove item"
                        />
                      )}
                      <T
                        as="div"
                        className="cdz-code"
                        style={{ color: z.color }}
                        v={z.code}
                        edit={edit}
                        hint="Code"
                        on={v =>
                          set(x => {
                            x.items[i].code = v
                          })
                        }
                      />
                      <T
                        as="div"
                        className="cdz-name"
                        v={z.name}
                        edit={edit}
                        hint="Name"
                        on={v =>
                          set(x => {
                            x.items[i].name = v
                          })
                        }
                      />
                    </div>
                  ))}
                  {edit && (
                    <button
                      type="button"
                      className="lv-add-card"
                      onClick={() =>
                        set(x => {
                          x.items.push({ id: newId('z'), code: 'NEW', name: 'Item name', color: c.theme.a1 })
                        })
                      }
                    >
                      + Add
                    </button>
                  )}
                </div>
              </div>
            </section>
          )

        if (s.type === 'features')
          return (
            <section key={s.id} id={s.id} className="lv-sec features-section">
              {sectionRail(s, si)}
              <T
                as="p"
                className="section-label"
                v={s.label}
                edit={edit}
                hint="Section label"
                on={v =>
                  set(x => {
                    x.label = v
                  })
                }
              />
              <T
                as="h2"
                className="section-title"
                v={s.title}
                edit={edit}
                hint="Section title"
                on={v =>
                  set(x => {
                    x.title = v
                  })
                }
              />
              <div className="features-grid">
                {s.items.map((f, i) => (
                  <article key={f.id} className="feature-card">
                    {edit && (
                      <ItemTools
                        edit={edit}
                        si={si}
                        idx={i}
                        count={s.items.length}
                        color={f.color}
                        onRemoveLabel="Remove card"
                        extra={
                          <select
                            aria-label="Icon"
                            value={f.icon}
                            onChange={e => {
                              const v = e.target.value as IconName
                              set(x => {
                                x.items[i].icon = v
                              })
                            }}
                          >
                            {(Object.keys(WEBSITE_ICONS) as IconName[]).map(k => (
                              <option key={k} value={k}>
                                {k}
                              </option>
                            ))}
                          </select>
                        }
                      />
                    )}
                    <div className="feature-icon" style={{ background: `${f.color}1f` }}>
                      <AppIcon name={WEBSITE_ICONS[f.icon] || 'operations'} size={34} on="dark" />
                    </div>
                    <T
                      as="h3"
                      className="feature-title"
                      v={f.title}
                      edit={edit}
                      hint="Card title"
                      on={v =>
                        set(x => {
                          x.items[i].title = v
                        })
                      }
                    />
                    <T
                      as="p"
                      className="feature-text"
                      multiline
                      v={f.text}
                      edit={edit}
                      hint="Card text"
                      on={v =>
                        set(x => {
                          x.items[i].text = v
                        })
                      }
                    />
                  </article>
                ))}
                {edit && (
                  <button
                    type="button"
                    className="lv-add-card"
                    onClick={() =>
                      set(x => {
                        x.items.push({
                          id: newId('f'),
                          icon: 'box',
                          color: c.theme.a1,
                          title: 'New feature',
                          text: 'Explain the benefit in a sentence or two.',
                        })
                      })
                    }
                  >
                    + Add card
                  </button>
                )}
              </div>
            </section>
          )

        return (
          <section key={s.id} id={s.id} className="lv-sec cta-section">
            {sectionRail(s, si)}
            <div className="cta-bg" aria-hidden="true" />
            <T
              as="h2"
              className="cta-title"
              v={s.title}
              edit={edit}
              hint="Closing headline"
              on={v =>
                set(x => {
                  x.title = v
                })
              }
            />
            <T
              as="p"
              className="cta-sub"
              multiline
              v={s.sub}
              edit={edit}
              hint="Closing text"
              on={v =>
                set(x => {
                  x.sub = v
                })
              }
            />
            <div className="cta-actions">
              <A
                className="btn-primary"
                link={s.primary}
                edit={edit}
                get={x => (x.sections[si] as CtaSection).primary}
                put={(x, l) => {
                  const n = clone(x)
                  ;(n.sections[si] as CtaSection).primary = l
                  return n
                }}
              />
              <A
                className="btn-ghost"
                link={s.secondary}
                edit={edit}
                get={x => (x.sections[si] as CtaSection).secondary}
                put={(x, l) => {
                  const n = clone(x)
                  ;(n.sections[si] as CtaSection).secondary = l
                  return n
                }}
              />
            </div>
          </section>
        )
      })}

      <footer className="footer">
        <div className="footer-brand">
          <Mark size={28} id="lvg2" />
          <div>
            <div className="footer-name notranslate">By{c.brand.name}</div>
            <T
              as="div"
              className="footer-tagline"
              v={c.brand.tagline}
              edit={edit}
              hint="Tagline"
              on={v =>
                up(n => {
                  n.brand.tagline = v
                })
              }
            />
          </div>
        </div>
        <T
          as="div"
          className="footer-copy"
          v={c.footer.note}
          edit={edit}
          hint="Footer note"
          on={v =>
            up(n => {
              n.footer.note = v
            })
          }
        />
      </footer>
    </div>
  )
}
