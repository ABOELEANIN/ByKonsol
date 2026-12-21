'use client'
import NextLink from 'next/link'
import { CSSProperties, KeyboardEvent, ReactNode, useEffect, useRef } from 'react'
import { ICONS, IconName, LandingContent, Link, Section, SWATCHES, newId } from './content'

/* ───────────────────────── editing plumbing ───────────────────────── */

export type Update = (fn: (c: LandingContent) => LandingContent) => void
export interface EditApi {
  set: Update
  /** open the button editor for the link at this path */
  editLink: (
    get: (c: LandingContent) => Link,
    put: (c: LandingContent, l: Link) => LandingContent,
    anchor: DOMRect,
  ) => void
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x))

/** Text that turns into an in-place editor when the page is being edited */
function T({
  v,
  on,
  as: Tag = 'span',
  className,
  style,
  multiline,
  edit,
  hint,
}: {
  v: string
  on?: (s: string) => void
  as?: any
  className?: string
  style?: CSSProperties
  multiline?: boolean
  edit?: EditApi | null
  hint?: string
}) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = ref.current
    if (el && edit && document.activeElement !== el && el.innerText !== v) el.innerText = v
  }, [v, edit])
  if (!edit || !on)
    return (
      <Tag className={className} style={style}>
        {v}
      </Tag>
    )
  return (
    <Tag
      ref={ref}
      className={`${className || ''} lv-ed`}
      style={style}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={hint || 'Edit text'}
      aria-multiline={!!multiline}
      data-hint={hint}
      onBlur={(e: any) => {
        const s = e.currentTarget.innerText.replace(/ /g, ' ').trim()
        if (s !== v) on(s)
      }}
      onKeyDown={(e: KeyboardEvent<HTMLElement>) => {
        if (e.key === 'Escape') {
          ;(e.currentTarget as HTMLElement).innerText = v
          ;(e.currentTarget as HTMLElement).blur()
        }
        if (e.key === 'Enter' && !multiline) {
          e.preventDefault()
          ;(e.currentTarget as HTMLElement).blur()
        }
      }}
      onPaste={(e: any) => {
        e.preventDefault()
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
      }}
    />
  )
}

/** A button-style link; while editing, clicking it opens the button editor */
function A({
  link,
  className,
  edit,
  get,
  put,
}: {
  link: Link
  className: string
  edit?: EditApi | null
  get: (c: LandingContent) => Link
  put: (c: LandingContent, l: Link) => LandingContent
}) {
  if (!edit)
    return (
      <a href={link.href} className={className}>
        {link.label}
      </a>
    )
  return (
    <button
      type="button"
      className={`${className} lv-btn-ed`}
      title="Change button text or where it goes"
      onClick={e => edit.editLink(get, put, (e.currentTarget as HTMLElement).getBoundingClientRect())}
    >
      {link.label}
      <span className="lv-pencil" aria-hidden="true">
        ✎
      </span>
    </button>
  )
}

function Icon({ name, color }: { name: IconName; color: string }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[name] || ICONS.box }}
    />
  )
}

function Mark({ size, id }: { size: number; id: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 80 80" fill="none">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--a1)" />
          <stop offset="50%" stopColor="var(--a2)" />
          <stop offset="100%" stopColor="var(--a3)" />
        </linearGradient>
      </defs>
      <rect width="80" height="80" rx="10" fill="var(--bg)" />
      <text x="20" y="63" fontFamily="Orbitron,sans-serif" fontWeight="900" fontSize="76" fill={`url(#${id})`}>
        K
      </text>
      <text
        x="3"
        y="73"
        fontFamily="Orbitron,sans-serif"
        fontWeight="900"
        fontSize="15"
        fill="#FFFFFF"
        letterSpacing="2"
        className="notranslate"
      >
        By
      </text>
    </svg>
  )
}

/* Item handles: move, duplicate, colour, remove */
function ItemTools({
  edit,
  si,
  idx,
  count,
  color,
  extra,
  onRemoveLabel,
}: {
  edit: EditApi
  si: number
  idx: number
  count: number
  color: string
  extra?: ReactNode
  onRemoveLabel: string
}) {
  const items = (c: LandingContent) => (c.sections[si] as any).items as any[]
  const move = (d: number) =>
    edit.set(c => {
      const n = clone(c)
      const it = items(n)
      const [x] = it.splice(idx, 1)
      it.splice(idx + d, 0, x)
      return n
    })
  return (
    <div className="lv-tools" role="toolbar" aria-label="Card tools">
      <button type="button" aria-label="Move earlier" disabled={idx === 0} onClick={() => move(-1)}>
        ‹
      </button>
      <button type="button" aria-label="Move later" disabled={idx === count - 1} onClick={() => move(1)}>
        ›
      </button>
      <span className="lv-swatches">
        {SWATCHES.slice(0, 6).map(s => (
          <button
            key={s}
            type="button"
            aria-label={`Colour ${s}`}
            className={s.toLowerCase() === color.toLowerCase() ? 'on' : ''}
            style={{ background: s }}
            onClick={() =>
              edit.set(c => {
                const n = clone(c)
                items(n)[idx].color = s
                return n
              })
            }
          />
        ))}
        <label className="lv-more" title="Any colour" style={{ background: color }}>
          <input
            type="color"
            aria-label="Pick any colour"
            value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#38bdf8'}
            onChange={e => {
              const v = e.target.value
              edit.set(c => {
                const n = clone(c)
                items(n)[idx].color = v
                return n
              })
            }}
          />
        </label>
      </span>
      {extra}
      <button
        type="button"
        aria-label="Duplicate"
        onClick={() =>
          edit.set(c => {
            const n = clone(c)
            const it = items(n)
            it.splice(idx + 1, 0, { ...clone(it[idx]), id: newId('i') })
            return n
          })
        }
      >
        ⧉
      </button>
      <button
        type="button"
        aria-label={onRemoveLabel}
        className="lv-danger"
        disabled={count === 1}
        onClick={() =>
          edit.set(c => {
            const n = clone(c)
            items(n).splice(idx, 1)
            return n
          })
        }
      >
        ✕
      </button>
    </div>
  )
}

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
        const set = (fn: (sec: any) => void) => up(n => fn(n.sections[si]))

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
                                if (v) x.items[i].features[fi] = v
                                else x.items[i].features.splice(fi, 1)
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
                                x.items[i].features.push('New point')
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
                            {(Object.keys(ICONS) as IconName[]).map(k => (
                              <option key={k} value={k}>
                                {k}
                              </option>
                            ))}
                          </select>
                        }
                      />
                    )}
                    <div className="feature-icon" style={{ background: `${f.color}1f` }}>
                      <Icon name={f.icon} color={f.color} />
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
                get={x => (x.sections[si] as any).primary}
                put={(x, l) => {
                  const n = clone(x)
                  ;(n.sections[si] as any).primary = l
                  return n
                }}
              />
              <A
                className="btn-ghost"
                link={s.secondary}
                edit={edit}
                get={x => (x.sections[si] as any).secondary}
                put={(x, l) => {
                  const n = clone(x)
                  ;(n.sections[si] as any).secondary = l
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

/* Page styles. Sizes respond to the page's own width (container queries), so the editor's phone preview shows the real phone layout. */
const CSS = `
.byk-land { container-type: inline-size; container-name: land; margin: 0; font-family: 'Exo 2', sans-serif; background: var(--bg); color: #F1F5F9; min-height: 100%; }
.byk-land * { box-sizing: border-box; }
.byk-land a { color: var(--a1); }
.byk-land :focus-visible { outline: 2px solid var(--a1); outline-offset: 3px; }
.byk-land .gradient-bar { height: 4px; background: linear-gradient(90deg, var(--a1), var(--a2), var(--a3)); }
.byk-land .byk-nav { position: sticky; top: 0; z-index: 20; background: color-mix(in srgb, var(--bg) 92%, transparent); backdrop-filter: blur(12px); border-bottom: 1px solid #0E1420; display: flex; align-items: center; justify-content: space-between; padding: 0 48px; height: 64px; gap: 16px; }
.byk-land .byk-brand { display: flex; align-items: center; gap: 12px; text-decoration: none; }
.byk-land .byk-wordmark { font-family: 'Orbitron', sans-serif; font-weight: 900; font-size: 18px; letter-spacing: .1em; color: #F1F5F9; }
.byk-land .nav-links { display: flex; align-items: center; gap: 28px; }
.byk-land .nav-link { font-size: 13px; font-weight: 600; letter-spacing: .08em; color: #94A3B8; text-decoration: none; text-transform: uppercase; }
.byk-land .nav-link:hover { color: var(--a1); }
.byk-land .nav-cta, .byk-land .nav-login { font-family: 'Orbitron', sans-serif; font-weight: 700; font-size: 11px; letter-spacing: .1em; padding: 9px 20px; border-radius: 4px; text-decoration: none; text-transform: uppercase; cursor: pointer; }
.byk-land .nav-cta { background: var(--a1); color: var(--bg); border: 1px solid var(--a1); }
.byk-land .nav-login { border: 1px solid #334155; color: #94A3B8; background: transparent; }
.byk-land .nav-login:hover { border-color: var(--a1); color: var(--a1); }
.byk-land .hero { min-height: 640px; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 80px 48px; text-align: center; position: relative; overflow: hidden; }
.byk-land .hero-grid { position: absolute; inset: 0; background-image: linear-gradient(color-mix(in srgb, var(--a1) 5%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--a1) 5%, transparent) 1px, transparent 1px); background-size: 48px 48px; pointer-events: none; }
.byk-land .hero-glow { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 600px; max-width: 100%; height: 400px; background: radial-gradient(ellipse, color-mix(in srgb, var(--a2) 14%, transparent) 0%, color-mix(in srgb, var(--a3) 6%, transparent) 50%, transparent 70%); pointer-events: none; }
.byk-land .hero > *:not(.hero-grid):not(.hero-glow) { position: relative; }
.byk-land .hero-eyebrow { font-family: 'Share Tech Mono', monospace; font-size: 12px; letter-spacing: .2em; color: var(--a1); text-transform: uppercase; margin: 0 0 24px; }
.byk-land .hero-title { font-family: 'Orbitron', sans-serif; font-weight: 900; font-size: 68px; line-height: 1.05; letter-spacing: -.02em; color: #F1F5F9; margin: 0 0 20px; max-width: 900px; overflow-wrap: anywhere; }
.byk-land .hero-title-gradient { background: linear-gradient(90deg, var(--a1), var(--a2), var(--a3)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; }
.byk-land .hero-sub { font-size: 18px; color: #94A3B8; max-width: 560px; line-height: 1.65; margin: 0 0 44px; }
.byk-land .hero-actions, .byk-land .cta-actions { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; justify-content: center; position: relative; }
.byk-land .btn-primary { background: linear-gradient(90deg, var(--a1), var(--a2)); color: var(--bg); border: 0; font-family: 'Orbitron', sans-serif; font-weight: 700; font-size: 12px; letter-spacing: .1em; padding: 15px 32px; min-height: 48px; border-radius: 4px; text-decoration: none; text-transform: uppercase; display: inline-flex; align-items: center; cursor: pointer; }
.byk-land .btn-ghost { border: 1px solid #334155; background: transparent; color: #94A3B8; font-weight: 600; font-size: 13px; letter-spacing: .05em; padding: 14px 28px; min-height: 48px; border-radius: 4px; text-decoration: none; text-transform: uppercase; display: inline-flex; align-items: center; cursor: pointer; font-family: 'Exo 2', sans-serif; }
.byk-land .btn-ghost:hover { border-color: var(--a1); color: var(--a1); }
.byk-land .lv-sec { position: relative; }
.byk-land .modules-section, .byk-land .features-section { padding: 80px 48px; max-width: 1200px; margin: 0 auto; }
.byk-land .section-label { font-family: 'Share Tech Mono', monospace; font-size: 12px; letter-spacing: .2em; color: var(--a1); text-transform: uppercase; margin: 0 0 12px; }
.byk-land .section-title { font-family: 'Orbitron', sans-serif; font-weight: 900; font-size: 36px; color: #F1F5F9; margin: 0 0 48px; letter-spacing: -.01em; }
.byk-land .modules-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 16px; }
.byk-land .module-card { background: color-mix(in srgb, var(--bg) 80%, #1a2238); border: 1px solid #0E1420; border-top: 3px solid var(--c); border-radius: 8px; padding: 32px; position: relative; }
.byk-land .module-code { font-family: 'Share Tech Mono', monospace; font-size: 12px; letter-spacing: .15em; margin-bottom: 12px; color: var(--c); }
.byk-land .module-name { font-family: 'Orbitron', sans-serif; font-weight: 700; font-size: 20px; color: #F1F5F9; margin: 0 0 10px; }
.byk-land .module-desc { font-size: 15px; color: #94A3B8; line-height: 1.65; margin: 0 0 20px; }
.byk-land .module-features { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.byk-land .module-feature { display: flex; align-items: center; gap: 10px; font-size: 14px; color: #94A3B8; }
.byk-land .feature-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; background: var(--c); }
.byk-land .cdz-section { padding: 80px 48px; background: color-mix(in srgb, var(--bg) 80%, #1a2238); border-top: 1px solid #0E1420; border-bottom: 1px solid #0E1420; }
.byk-land .cdz-inner { max-width: 1200px; margin: 0 auto; }
.byk-land .cdz-sub { color: #94A3B8; font-size: 16px; max-width: 560px; line-height: 1.65; margin: -28px 0 0; }
.byk-land .cdz-grid { display: grid; grid-template-columns: repeat(5, minmax(0,1fr)); gap: 12px; margin-top: 48px; }
.byk-land .cdz-card { background: var(--bg); border: 1px solid #0E1420; border-radius: 6px; padding: 20px 16px; position: relative; }
.byk-land .cdz-code { font-family: 'Share Tech Mono', monospace; font-size: 20px; margin-bottom: 6px; }
.byk-land .cdz-name { font-size: 13px; color: #94A3B8; }
.byk-land .features-grid { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 24px; }
.byk-land .feature-card { background: color-mix(in srgb, var(--bg) 80%, #1a2238); border: 1px solid #0E1420; border-radius: 8px; padding: 32px; position: relative; }
.byk-land .feature-icon { width: 44px; height: 44px; border-radius: 6px; display: flex; align-items: center; justify-content: center; margin-bottom: 20px; }
.byk-land .feature-title { font-family: 'Orbitron', sans-serif; font-weight: 700; font-size: 15px; color: #F1F5F9; margin: 0 0 10px; letter-spacing: .03em; }
.byk-land .feature-text { font-size: 15px; color: #94A3B8; line-height: 1.65; margin: 0; }
.byk-land .cta-section { padding: 100px 48px; text-align: center; overflow: hidden; }
.byk-land .cta-bg { position: absolute; inset: 0; background: radial-gradient(ellipse at center bottom, color-mix(in srgb, var(--a2) 12%, transparent) 0%, transparent 60%); pointer-events: none; }
.byk-land .cta-title { font-family: 'Orbitron', sans-serif; font-weight: 900; font-size: 48px; color: #F1F5F9; margin: 0 0 20px; position: relative; }
.byk-land .cta-sub { font-size: 17px; color: #94A3B8; margin: 0 0 44px; position: relative; }
.byk-land .footer { border-top: 1px solid #0E1420; padding: 40px 48px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.byk-land .footer-brand { display: flex; align-items: center; gap: 12px; }
.byk-land .footer-name { font-family: 'Orbitron', sans-serif; font-weight: 900; font-size: 14px; color: #F1F5F9; letter-spacing: .08em; }
.byk-land .footer-tagline, .byk-land .footer-copy { font-family: 'Share Tech Mono', monospace; font-size: 11px; letter-spacing: .14em; color: #64748B; text-transform: uppercase; }
@container land (max-width: 1024px) {
  .byk-land .cdz-grid { grid-template-columns: repeat(3, minmax(0,1fr)); }
  .byk-land .features-grid { grid-template-columns: repeat(2, minmax(0,1fr)); }
}
@container land (max-width: 760px) {
  .byk-land .byk-nav { padding: 0 16px; }
  .byk-land .nav-link, .byk-land .nav-cta { display: none; }
  .byk-land .nav-login { min-height: 44px; display: inline-flex; align-items: center; }
  .byk-land .hero { padding: 64px 20px; min-height: 540px; }
  .byk-land .hero-title { font-size: 40px; }
  .byk-land .modules-section, .byk-land .cdz-section, .byk-land .features-section { padding: 56px 20px; }
  .byk-land .section-title { font-size: 26px; margin-bottom: 32px; }
  .byk-land .cdz-sub { margin-top: -16px; }
  .byk-land .modules-grid, .byk-land .features-grid { grid-template-columns: minmax(0,1fr); }
  .byk-land .cdz-grid { grid-template-columns: repeat(2, minmax(0,1fr)); }
  .byk-land .cta-section { padding: 72px 20px; }
  .byk-land .cta-title { font-size: 30px; }
  .byk-land .footer { flex-direction: column; padding: 32px 20px; align-items: flex-start; }
}
@container land (max-width: 430px) { .byk-land .hero-title { font-size: 30px; } }
@media (prefers-reduced-motion: reduce) { .byk-land * { scroll-behavior: auto !important; } }

/* ── edit mode ── */
.byk-land.is-editing .byk-nav { position: relative; }
.byk-land.is-editing .lv-ed { outline: 1px dashed transparent; outline-offset: 3px; border-radius: 2px; cursor: text; min-width: 1ch; display: inline-block; transition: outline-color .12s; }
.byk-land.is-editing p.lv-ed, .byk-land.is-editing h2.lv-ed, .byk-land.is-editing h3.lv-ed, .byk-land.is-editing div.lv-ed { display: block; }
.byk-land.is-editing .lv-ed:hover { outline-color: color-mix(in srgb, var(--a1) 60%, transparent); }
.byk-land.is-editing .lv-ed:focus { outline: 2px solid var(--a1); background: color-mix(in srgb, var(--a1) 7%, transparent); }
.byk-land.is-editing .lv-ed:empty::before { content: attr(data-hint); color: #475569; }
.byk-land .lv-btn-ed { position: relative; }
.byk-land .lv-pencil { margin-left: 10px; font-size: 12px; opacity: .55; }
.byk-land .lv-tools, .byk-land .lv-rail { font-family: 'Exo 2', sans-serif; display: flex; align-items: center; gap: 4px; background: #F1F5F9; color: #0F172A; border-radius: 8px; padding: 4px; box-shadow: 0 6px 20px rgba(0,0,0,.35); z-index: 15; }
.byk-land .lv-tools { position: absolute; top: -18px; right: 10px; opacity: 0; pointer-events: none; transition: opacity .12s; }
.byk-land article:hover > .lv-tools, .byk-land .cdz-card:hover > .lv-tools, .byk-land .lv-tools:focus-within { opacity: 1; pointer-events: auto; }
.byk-land .lv-tools button, .byk-land .lv-rail button { border: 0; background: transparent; color: #0F172A; min-width: 30px; height: 30px; border-radius: 6px; cursor: pointer; font-size: 14px; font-family: inherit; padding: 0 8px; }
.byk-land .lv-tools button:hover:not(:disabled), .byk-land .lv-rail button:hover:not(:disabled) { background: #E2E8F0; }
.byk-land .lv-tools button:disabled, .byk-land .lv-rail button:disabled { opacity: .3; cursor: default; }
.byk-land .lv-tools .lv-danger, .byk-land .lv-rail .lv-danger { color: #DC2626; }
.byk-land .lv-tools select { height: 30px; border: 1px solid #CBD5E1; border-radius: 6px; font-size: 12px; background: #fff; color: #0F172A; }
.byk-land .lv-swatches { display: flex; align-items: center; gap: 3px; padding: 0 4px; border-left: 1px solid #CBD5E1; border-right: 1px solid #CBD5E1; }
.byk-land .lv-swatches button { min-width: 18px !important; width: 18px; height: 18px !important; border-radius: 50% !important; padding: 0 !important; border: 2px solid #fff !important; box-shadow: 0 0 0 1px #CBD5E1; }
.byk-land .lv-swatches button.on { box-shadow: 0 0 0 2px #0F172A; }
.byk-land .lv-more { width: 18px; height: 18px; border-radius: 50%; border: 2px dashed #fff; box-shadow: 0 0 0 1px #94A3B8; cursor: pointer; position: relative; overflow: hidden; }
.byk-land .lv-more input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.byk-land .lv-rail { position: absolute; top: 10px; left: 10px; opacity: .2; transition: opacity .12s; font-size: 12px; }
.byk-land .lv-sec:hover > .lv-rail, .byk-land .lv-rail:focus-within { opacity: 1; }
.byk-land .lv-navlabel { display: flex; align-items: center; gap: 6px; padding: 0 6px; border-left: 1px solid #CBD5E1; border-right: 1px solid #CBD5E1; color: #475569; }
.byk-land .lv-navlabel input { width: 96px; height: 28px; border: 1px solid #CBD5E1; border-radius: 6px; padding: 0 6px; font-size: 12px; color: #0F172A; background: #fff; }
.byk-land .lv-add-card { border: 1.5px dashed #334155; background: transparent; color: #94A3B8; border-radius: 8px; min-height: 96px; cursor: pointer; font-family: 'Exo 2', sans-serif; font-size: 14px; font-weight: 600; }
.byk-land .lv-add-card:hover { border-color: var(--a1); color: var(--a1); }
.byk-land .lv-add-inline { border: 0; background: transparent; color: var(--a1); cursor: pointer; font-size: 13px; padding: 4px 0; font-family: inherit; }
.byk-land .lv-hidden { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin: 0 48px; padding: 12px 16px; border: 1px dashed #334155; border-radius: 8px; color: #64748B; font-size: 13px; }
.byk-land .lv-hidden button { border: 1px solid #334155; background: transparent; color: #CBD5E1; border-radius: 6px; padding: 8px 12px; cursor: pointer; font-family: inherit; }
`
