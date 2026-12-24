'use client'
// Website > Sign-in page: the Portal Super Admin changes the words and pictures of /login and publishes them.
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { siteContent } from '../../data/site'
import { publishSite } from '../../data/platform'
import { DEFAULT_LOGIN, LoginContent, loginBackground, normalizeLogin } from '@/components/login/loginContent'

const DRAFT = 'byk-login-draft'
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function readFile(f: File): Promise<string> {
  return new Promise((ok, bad) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result || ''))
    r.onerror = () => bad(r.error)
    r.readAsDataURL(f)
  })
}
/** Makes a photo small enough to load fast on the sign-in page: at most 1920 px wide, JPEG */
async function shrinkPhoto(f: File): Promise<string> {
  const src = await readFile(f)
  const im = new Image()
  await new Promise<void>((ok, bad) => {
    im.onload = () => ok()
    im.onerror = () => bad(new Error('bad image'))
    im.src = src
  })
  const k = Math.min(1, 1920 / Math.max(1, im.naturalWidth))
  const cv = document.createElement('canvas')
  cv.width = Math.max(1, Math.round(im.naturalWidth * k))
  cv.height = Math.max(1, Math.round(im.naturalHeight * k))
  cv.getContext('2d')!.drawImage(im, 0, 0, cv.width, cv.height)
  return cv.toDataURL('image/jpeg', 0.8)
}

const Mark = () => (
  <svg width="64" height="64" viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="leGL" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#38BDF8" />
        <stop offset="50%" stopColor="#6366F1" />
        <stop offset="100%" stopColor="#A855F7" />
      </linearGradient>
    </defs>
    <rect width="80" height="80" rx="10" fill="#06080D" stroke="#0E1420" strokeWidth="1" />
    <text x="20" y="63" fontFamily="'Poppins',sans-serif" fontWeight="900" fontSize="76" fill="url(#leGL)">
      K
    </text>
    <text
      x="3"
      y="73"
      fontFamily="'Poppins',sans-serif"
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

/** What /login looks like with these words and pictures (the sign-in buttons below the form are left out) */
function Preview({ c }: { c: LoginContent }) {
  const box: React.CSSProperties = {
    width: '100%',
    background: 'var(--byk-bg)',
    border: '1px solid var(--byk-border)',
    borderRadius: 6,
    color: 'var(--byk-dim)',
    padding: '10px 14px',
    fontSize: 14,
  }
  const lab: React.CSSProperties = {
    display: 'block',
    fontSize: 12,
    color: 'var(--byk-sub)',
    letterSpacing: '0.03em',
    marginBottom: 6,
  }
  return (
    <div className="le-prev" style={{ background: loginBackground(c) }}>
      <div className="le-card">
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
            {c.logo ? (
              <img src={c.logo} alt="" style={{ maxWidth: 160, maxHeight: 64, objectFit: 'contain' }} />
            ) : (
              <Mark />
            )}
          </div>
          {c.brand && (
            <div style={{ fontWeight: 900, fontSize: 22, color: 'var(--byk-text)', letterSpacing: '0.03em' }}>
              {c.brand}
            </div>
          )}
          {c.tagline && (
            <div style={{ fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em', marginTop: 4 }}>
              {c.tagline}
            </div>
          )}
          {c.note && (
            <div style={{ fontSize: 13, color: 'var(--byk-sub)', marginTop: 12, whiteSpace: 'pre-line' }}>{c.note}</div>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <span style={lab}>{c.userLabel}</span>
            <div style={box}>{c.userPlaceholder || ' '}</div>
          </div>
          <div>
            <span style={lab}>{c.passLabel}</span>
            <div style={box}>••••••••</div>
          </div>
          <div
            style={{
              background: '#38BDF8',
              color: '#06080D',
              borderRadius: 6,
              padding: '11px 24px',
              fontWeight: 700,
              fontSize: 13,
              letterSpacing: '0.03em',
              textAlign: 'center',
              marginTop: 4,
            }}
          >
            {c.signIn}
          </div>
        </div>
        <div style={{ margin: '16px 0 0', fontSize: 12, color: 'var(--byk-dim)', textAlign: 'center' }}>
          Google · LinkedIn · organization SSO
        </div>
        {c.footer && (
          <div
            style={{
              marginTop: 20,
              textAlign: 'center',
              fontSize: 12,
              color: 'var(--byk-muted)',
              letterSpacing: '0.03em',
            }}
          >
            {c.footer}
          </div>
        )}
      </div>
    </div>
  )
}

/** The line under the title: what the visitors see now */
function stateOf(dirty: boolean, publishedAt: string | null) {
  if (dirty) return 'Unpublished changes'
  if (!publishedAt) return 'Showing the original design'
  return `Published ${new Date(publishedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
}

/** What was changed here before and not published, when the published page is still the same one. */
function keptDraft(base: string | null) {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT) || 'null')
    if (d?.c && d.base === base) return normalizeLogin(d.c)
    localStorage.removeItem(DRAFT)
  } catch {}
  return null
}

const Logo = ({ src }: { src: string }) => (src ? <img src={src} alt="" /> : <Mark />)
const Told = ({ text, ok }: { text: string; ok: boolean }) => (
  <div className={`le-note ${ok ? '' : 'bad'}`} role="status">
    {text}
  </div>
)

function Upload({ accept, pick }: { accept: string; pick: (f: File) => void }) {
  return (
    <input
      type="file"
      accept={accept}
      onChange={e => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (f) pick(f)
      }}
    />
  )
}

type Draft = ReturnType<typeof useLoginDraft>
/** The words and pictures of the page, one box each */
function LoginForm({ c, put, flash }: Pick<Draft, 'c' | 'put' | 'flash'>) {
  async function pickLogo(f: File) {
    if (!/^image\/(png|svg\+xml|jpeg|webp)$/.test(f.type)) {
      flash('Use a PNG, SVG, JPG or WebP picture for the logo.', false)
      return
    }
    if (f.size > 150 * 1024) {
      flash('The logo must be 150 KB or smaller.', false)
      return
    }
    put('logo', await readFile(f))
  }
  async function pickPhoto(f: File) {
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) {
      flash('Use a JPG, PNG or WebP picture for the background.', false)
      return
    }
    if (f.size > 15 * 1024 * 1024) {
      flash('The background picture must be 15 MB or smaller.', false)
      return
    }
    try {
      const v = await shrinkPhoto(f)
      if (v.length > 900 * 1024) {
        flash('This picture is still too large after resizing. Try a simpler or smaller picture.', false)
        return
      }
      put('image', v)
    } catch {
      flash('Could not read this picture.', false)
    }
  }

  const text = (
    k: 'brand' | 'tagline' | 'userLabel' | 'userPlaceholder' | 'passLabel' | 'signIn' | 'footer',
    label: string,
    max = 80,
  ) => (
    <label className="le-field">
      {label}
      <input
        type="text"
        maxLength={max}
        value={c[k]}
        placeholder={DEFAULT_LOGIN[k]}
        onChange={e => put(k, e.target.value)}
      />
    </label>
  )

  return (
    <>
      <h3>Logo</h3>
      <div className="le-row">
        <span className="le-logo">
          <Logo src={c.logo} />
        </span>
        <label className="le-btn le-upload">
          Upload logo
          <Upload accept="image/png,image/svg+xml,image/jpeg,image/webp" pick={pickLogo} />
        </label>
        <button type="button" className="le-btn le-quiet" disabled={!c.logo} onClick={() => put('logo', '')}>
          Use the ByK mark
        </button>
      </div>
      <h3>Words</h3>
      {text('brand', 'Name under the logo', 40)}
      {text('tagline', 'Line under the name')}
      <label className="le-field">
        Message under the name (optional)
        <textarea
          rows={2}
          maxLength={300}
          value={c.note}
          onChange={e => put('note', e.target.value)}
          placeholder="For example: The portal will be offline on Friday from 22:00 to 23:00."
        />
      </label>
      {text('userLabel', 'Username box title', 40)}
      {text('userPlaceholder', 'Example shown in the username box')}
      {text('passLabel', 'Password box title', 40)}
      {text('signIn', 'Sign-in button', 30)}
      {text('footer', 'Line at the bottom of the box')}
      <h3>Background picture</h3>
      <div className="le-row">
        <label className="le-btn le-upload">
          {c.image ? 'Change picture' : 'Upload picture'}
          <Upload accept="image/jpeg,image/png,image/webp" pick={pickPhoto} />
        </label>
        <button type="button" className="le-btn le-quiet" disabled={!c.image} onClick={() => put('image', '')}>
          Remove picture
        </button>
      </div>
      {c.image && (
        <label className="le-field">
          Darken the picture: {c.dim}%
          <input
            type="range"
            min={0}
            max={90}
            step={5}
            value={c.dim}
            onChange={e => put('dim', Number(e.target.value))}
          />
        </label>
      )}
    </>
  )
}

/** What is published, and what was changed here and not published yet */
function useLoginDraft() {
  const supabase = useMemo(() => createClient(), [])
  const [published, setPublished] = useState<LoginContent>(DEFAULT_LOGIN)
  const [hasRow, setHasRow] = useState(false)
  const [at, setAt] = useState<string | null>(null)
  const [c, setC] = useState<LoginContent>(DEFAULT_LOGIN)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null)

  function flash(text: string, ok = true) {
    setNote({ text, ok })
    window.setTimeout(() => setNote(n => (n?.text === text ? null : n)), 6000)
  }

  useEffect(() => {
    let off = false
    ;(async () => {
      const { data, error } = await siteContent(supabase, 'login')
      if (off) return
      // without the published page nothing may be changed: publishing would put the original design over it
      if (error) {
        setNote({ text: `Could not load the sign-in page: ${error.message}`, ok: false })
        return
      }
      const { content = null, updated_at = null } = data || {}
      const live = normalizeLogin(content)
      setPublished(live)
      setHasRow(!!data)
      setAt(updated_at)
      setC(live)
      const mine = keptDraft(updated_at)
      if (mine && !same(mine, live)) {
        setC(mine)
        flash('Your unpublished changes from last time are back. Publish them or discard them.')
      }
      setLoaded(true)
    })()
    return () => {
      off = true
    }
  }, [supabase])
  useEffect(() => {
    if (!loaded) return
    try {
      if (same(c, published)) localStorage.removeItem(DRAFT)
      else localStorage.setItem(DRAFT, JSON.stringify({ base: at, c }))
    } catch {}
  }, [c, published, at, loaded])

  const dirty = !same(c, published)
  const put = <K extends keyof LoginContent>(k: K, v: LoginContent[K]) => setC(x => ({ ...x, [k]: v }))

  async function publish() {
    setBusy(true)
    const { data, error } = await publishSite(supabase, { p_key: 'login', p_content: c })
    setBusy(false)
    if (error) {
      flash(`Not published: ${error.message}`, false)
      return
    }
    setPublished(c)
    setHasRow(true)
    setAt(String(data))
    try {
      localStorage.removeItem(DRAFT)
      localStorage.removeItem('byk-login-content')
    } catch {}
    flash(
      'Published. The sign-in page shows these changes now. New words are translated into every language within a few minutes.',
    )
  }
  return { note, flash, published, publishedAt: hasRow ? at : null, c, setC, put, loaded, busy, dirty, publish }
}

export default function LoginEditor() {
  const { note, flash, published, publishedAt, c, setC, put, loaded, busy, dirty, publish } = useLoginDraft()
  function discard() {
    if (!window.confirm('Throw away all changes since the last publish?')) return
    setC(published)
  }
  function restore() {
    if (
      !window.confirm(
        'Put back the original words and pictures of the sign-in page? Nothing changes on the website until you publish.',
      )
    )
      return
    setC(DEFAULT_LOGIN)
  }
  return (
    <div className="le">
      <style dangerouslySetInnerHTML={{ __html: LE_CSS }} />
      <div className="le-bar" role="toolbar" aria-label="Sign-in page editor">
        <div className="le-title">
          <strong>Sign-in page</strong>
          <span>{loaded ? stateOf(dirty, publishedAt) : !note && 'Loading…'}</span>
        </div>
        <div className="le-spacer" />
        <a className="le-btn" href="/login" target="_blank" rel="noopener noreferrer">
          View sign-in page
        </a>
        <button type="button" className="le-btn le-quiet" onClick={discard} disabled={!dirty}>
          Discard
        </button>
        <button type="button" className="le-btn le-primary" onClick={publish} disabled={!dirty || busy || !loaded}>
          {busy ? 'Publishing…' : 'Publish'}
        </button>
      </div>
      {note && <Told {...note} />}
      <p className="le-help">
        Change the words and pictures of the sign-in page. Empty boxes are left out of the page. Nothing changes on the
        website until you press Publish.
      </p>
      <div className="le-cols">
        <div className="le-form">
          <LoginForm {...{ c, put, flash }} />
          <h3>Start over</h3>
          <div>
            <button type="button" className="le-btn le-quiet" onClick={restore}>
              Restore the original design
            </button>
          </div>
        </div>
        <div className="le-side">
          <h3>Preview</h3>
          <Preview c={c} />
        </div>
      </div>
    </div>
  )
}

const LE_CSS = `
.le { display: flex; flex-direction: column; min-height: 100%; font-family: 'Poppins', sans-serif; color: var(--byk-text); }
.le-bar { position: sticky; top: 0; z-index: 40; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 10px 16px; background: var(--byk-surface); border-bottom: 1px solid var(--byk-border); }
.le-title { display: flex; flex-direction: column; min-width: 150px; }
.le-title strong { font-size: 15px; }
.le-title span { font-size: 12px; color: var(--byk-sub); }
.le-spacer { flex: 1; }
.le-btn { position: relative; font-family: inherit; font-size: 13px; font-weight: 600; min-height: 36px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--byk-muted); background: transparent; color: var(--byk-text); cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; }
.le-btn:disabled { opacity: .4; cursor: default; }
.le-btn:hover:not(:disabled) { border-color: #38BDF8; }
.le .le-primary { background: #38BDF8; border-color: #38BDF8; color: #06080D; }
.le .le-primary:disabled { background: transparent; color: var(--byk-sub); border-color: var(--byk-muted); }
.le .le-quiet { border-color: transparent; }
.le-upload input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.le-upload:focus-within { outline: 2px solid var(--byk-text); outline-offset: 2px; }
.le-note { margin: 10px 16px 0; padding: 10px 14px; border-radius: 8px; background: rgba(34,197,94,.12); border: 1px solid rgba(34,197,94,.4); font-size: 14px; }
.le-note.bad { background: rgba(239,68,68,.12); border-color: rgba(239,68,68,.45); }
.le-help { margin: 12px 16px 0; font-size: 13px; color: var(--byk-sub); max-width: 78ch; }
.le-cols { display: grid; grid-template-columns: minmax(280px, 420px) minmax(0, 1fr); gap: 20px; padding: 16px; align-items: start; }
.le-form { display: flex; flex-direction: column; gap: 10px; }
.le-form h3, .le-side h3 { margin: 8px 0 0; font-size: 13px; font-weight: 700; color: var(--byk-sub); }
.le-field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--byk-sub); }
.le-field input[type=text], .le-field textarea { font-family: inherit; font-size: 15px; padding: 9px 10px; border-radius: 8px; border: 1px solid var(--byk-muted); background: var(--byk-bg); color: var(--byk-text); resize: vertical; }
.le-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.le-logo { display: inline-flex; align-items: center; justify-content: center; width: 72px; height: 72px; border: 1px solid var(--byk-border); border-radius: 8px; background: var(--byk-bg); }
.le-logo img { max-width: 64px; max-height: 64px; object-fit: contain; }
.le-logo svg { width: 56px; height: 56px; }
.le-side { position: sticky; top: 70px; display: flex; flex-direction: column; gap: 10px; }
.le-prev { border: 1px solid var(--byk-border); border-radius: 10px; min-height: 560px; display: flex; align-items: center; justify-content: center; padding: 28px 16px; }
.le-card { width: 100%; max-width: 400px; background: var(--byk-surface); border: 1px solid var(--byk-border); border-radius: 12px; padding: 36px 32px; box-shadow: 0 0 60px rgba(56,189,248,0.06); }
.le :focus-visible { outline: 2px solid #38BDF8; outline-offset: 2px; }
@media (max-width: 900px) { .le-cols { grid-template-columns: minmax(0, 1fr); } .le-side { position: static; } }
`
