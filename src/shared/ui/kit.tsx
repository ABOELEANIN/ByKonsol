'use client'
import { errorText } from '@/shared/lib/format'
import { Children, createContext, useCallback, useContext, useId, type CSSProperties, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { PasswordBox } from './PasswordBox'
import { useBriefly } from './useBriefly'
import { useTyped } from './useTyped'
import { useCollapsed, Chevron, PlusBox } from './Collapse'

export const C = {
  bg: 'var(--byk-bg)',
  surface: 'var(--byk-surface)',
  border: 'var(--byk-border)',
  line: 'var(--byk-muted)',
  text: 'var(--byk-text)',
  sec: 'var(--byk-sub)',
  muted: 'var(--byk-dim2)',
  faint: 'var(--byk-dim)',
  blue: '#129AF1',
  indigo: '#4754E8',
  purple: '#8844F5',
  green: '#22C55E',
  amber: '#FBBF24',
  orange: '#F97316',
  red: '#EF4444',
}
export const mono = "'Poppins',sans-serif"
export const orb = "'Poppins',sans-serif"
export const exo = "'Poppins',sans-serif"

export function PageHeader({
  kicker,
  title,
  sub,
  right,
}: {
  kicker?: string
  title: string
  sub?: string
  right?: ReactNode
}) {
  return (
    <div
      className="byk-pagehead"
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        gap: 16,
        marginBottom: 22,
        flexWrap: 'wrap',
      }}
    >
      <div>
        {kicker && (
          <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em', marginBottom: 4 }}>
            {kicker}
          </div>
        )}
        <h1
          style={{ margin: 0, fontFamily: orb, fontWeight: 700, fontSize: 20, color: C.text, letterSpacing: '0.01em' }}
        >
          {title}
        </h1>
        {sub && (
          <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em', marginTop: 4 }}>
            {sub}
          </div>
        )}
      </div>
      {right}
    </div>
  )
}

type Fold = { collapsed: boolean; toggle: () => void }
function PanelTitle({
  title,
  right,
  collapsed,
  toggle,
}: {
  title: string
  right?: ReactNode
  collapsed: boolean
  toggle?: () => void
}) {
  return (
    <div
      className="byk-wrap"
      role="presentation"
      onClick={toggle}
      style={{
        padding: '10px 16px',
        borderBottom: collapsed ? 'none' : `1px solid ${C.border}`,
        background: C.bg,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        cursor: toggle ? 'pointer' : undefined,
        userSelect: 'none',
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {toggle && <Chevron collapsed={collapsed} onClick={toggle} color={C.faint} size={10} />}
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>{title}</span>
      </span>
      <span role="presentation" onClick={e => e.stopPropagation()}>
        {right}
      </span>
    </div>
  )
}
function PanelFoot({ collapsed, toggle }: Fold) {
  return (
    <button
      type="button"
      onClick={toggle}
      style={{
        display: 'block',
        width: '100%',
        background: C.bg,
        border: 'none',
        borderTop: `1px solid ${C.border}`,
        cursor: 'pointer',
        color: C.faint,
        fontFamily: mono,
        fontSize: 11,
        letterSpacing: '0.03em',
        padding: '3px 0',
      }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <PlusBox open={!collapsed} size={12} />
        {collapsed ? 'EXPAND' : 'COLLAPSE'}
      </span>
    </button>
  )
}

/** Only a panel with a name of its own remembers whether it is folded. */
function usePanelKey(id: string | undefined, title: string | undefined, collapsible: boolean) {
  const path = usePathname() || ''
  const name = id || title?.split(' · ')[0]
  return name && collapsible ? path + '#' + name : null
}

export function Panel({
  children,
  style,
  title,
  right,
  id,
  open = false,
}: {
  children: ReactNode
  style?: CSSProperties
  title?: string
  right?: ReactNode
  id?: string
  /** Not folded at first: the person came for what is in it */
  open?: boolean
}) {
  const kids = Children.toArray(children)
  // Titled panels collapse to their title bar; untitled ones to their first block (their own header).
  const collapsible = kids.length > (title ? 0 : 1)
  const [collapsed, setCollapsed] = useCollapsed(usePanelKey(id, title, collapsible), collapsible && !open)
  const toggle = () => setCollapsed(!collapsed)
  return (
    <div
      style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden', ...style }}
    >
      {title && <PanelTitle {...{ title, right, collapsed }} toggle={collapsible ? toggle : undefined} />}
      {collapsed ? !title && kids[0] : children}
      {!title && collapsible && <PanelFoot collapsed={collapsed} toggle={toggle} />}
    </div>
  )
}

export function Btn({
  children,
  onClick,
  color = C.blue,
  variant = 'solid',
  disabled,
  type = 'button',
  small,
  title,
  expanded,
}: {
  children: ReactNode
  onClick?: () => void
  color?: string
  variant?: 'solid' | 'ghost'
  disabled?: boolean
  type?: 'button' | 'submit'
  small?: boolean
  title?: string
  /** For a button that unfolds something: whether it is open */
  expanded?: boolean
}) {
  const look: CSSProperties =
    variant === 'solid'
      ? { background: color, color: 'var(--byk-bg)', border: `1px solid ${color}`, fontFamily: orb, fontWeight: 700 }
      : { background: 'transparent', color, border: `1px solid ${color}66`, fontFamily: mono, fontWeight: 400 }
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-expanded={expanded}
      style={{
        ...look,
        borderRadius: 6,
        padding: small ? '4px 10px' : '8px 16px',
        cursor: disabled ? 'not-allowed' : 'pointer',
        fontSize: small ? 9 : 10,
        letterSpacing: '0.03em',
        opacity: disabled ? 0.45 : 1,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </button>
  )
}

export function Badge({ children, color = C.sec }: { children: ReactNode; color?: string }) {
  return (
    <span
      style={{
        fontFamily: mono,
        fontSize: 11,
        color,
        border: `1px solid ${color}44`,
        background: `${color}10`,
        borderRadius: 3,
        padding: '2px 6px',
        letterSpacing: '0.03em',
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </span>
  )
}

/** The id of the label a Field shows, so that the control inside it is announced with that name */
const FieldLabel = createContext<string | undefined>(undefined)

function Label({ id, children, required }: { id?: string; children: ReactNode; required?: boolean }) {
  return (
    <label
      id={id}
      style={{
        fontFamily: mono,
        fontSize: 12,
        color: C.muted,
        letterSpacing: '0.03em',
        display: 'block',
        marginBottom: 6,
      }}
    >
      {children}
      {required && <span style={{ color: C.red, marginInlineStart: 4 }}>*</span>}
    </label>
  )
}

export const inputStyle: CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  background: C.bg,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: '9px 12px',
  color: C.text,
  fontFamily: exo,
  fontSize: 14,
  outline: 'none',
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const label = useContext(FieldLabel)
  return (
    <input
      aria-labelledby={props['aria-label'] ? undefined : label}
      {...props}
      style={{ ...inputStyle, ...(props.style || {}) }}
    />
  )
}

/** A larger text box. It takes its name from the Field around it; its look is the caller's. */
export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const label = useContext(FieldLabel)
  return <textarea aria-labelledby={props['aria-label'] ? undefined : label} {...props} />
}

/** Input for a password, with the eye that shows it. */
export function PasswordInput(props: React.ComponentProps<typeof PasswordBox>) {
  const label = useContext(FieldLabel)
  return (
    <PasswordBox
      aria-labelledby={props['aria-label'] ? undefined : label}
      {...props}
      style={{ ...inputStyle, ...(props.style || {}) }}
    />
  )
}

export function Select({
  value,
  onChange,
  options,
  placeholder,
  style,
  disabled,
  'aria-label': name,
}: {
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string; group?: string }[]
  placeholder?: string
  style?: CSSProperties
  disabled?: boolean
  /** Its name for a screen reader, when it is not inside a Field; else the placeholder or the first choice ("All types") */
  'aria-label'?: string
}) {
  const label = useContext(FieldLabel)
  const groups = Array.from(new Set(options.map(o => o.group || '')))
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      disabled={disabled}
      style={{ ...inputStyle, ...(disabled && { opacity: 0.6 }), ...style }}
      aria-labelledby={name ? undefined : label}
      aria-label={name || (label ? undefined : placeholder || options[0]?.label)}
    >
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {groups.map(g =>
        g ? (
          <optgroup key={g} label={g}>
            {options
              .filter(o => o.group === g)
              .map(o => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
          </optgroup>
        ) : (
          options
            .filter(o => !o.group)
            .map(o => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))
        ),
      )}
    </select>
  )
}

export function Field({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  const id = useId()
  return (
    <div>
      <Label id={id} required={required}>
        {label}
      </Label>
      <FieldLabel.Provider value={id}>{children}</FieldLabel.Provider>
    </div>
  )
}

export function Th({ children, sort }: { children?: ReactNode; sort?: 'ascending' | 'descending' | 'none' }) {
  return (
    <th
      aria-sort={sort}
      style={{
        padding: '9px 14px',
        textAlign: 'start',
        fontFamily: mono,
        fontSize: 11,
        color: C.faint,
        letterSpacing: '0.03em',
        fontWeight: 400,
        borderBottom: `1px solid ${C.border}`,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </th>
  )
}
export function Td({ children, style, dir }: { children?: ReactNode; style?: CSSProperties; dir?: 'auto' }) {
  return (
    <td
      dir={dir}
      style={{
        padding: '10px 14px',
        fontFamily: exo,
        fontSize: 13,
        color: C.sec,
        borderBottom: `1px solid ${C.border}`,
        verticalAlign: 'middle',
        ...style,
      }}
    >
      {children}
    </td>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        padding: '36px 20px',
        textAlign: 'center',
        fontFamily: mono,
        fontSize: 12,
        color: C.faint,
        letterSpacing: '0.03em',
      }}
    >
      {children}
    </div>
  )
}

export function Drawer({
  open,
  onClose,
  title,
  kicker,
  children,
  footer,
  width: _width,
}: {
  open: boolean
  onClose: () => void
  title: string
  kicker?: string
  children: ReactNode
  footer?: ReactNode
  width?: number
}) {
  const { onInput, mayClose } = useTyped(open)
  if (!open) return null
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', justifyContent: 'flex-end' }}>
      <div
        aria-hidden="true"
        onClick={() => mayClose() && onClose()}
        style={{ flex: 1, background: 'rgba(0,0,0,0.55)' }}
      />
      <div
        className="byk-drawer"
        onInput={onInput}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{
          width: '80vw',
          background: C.surface,
          borderInlineStart: `1px solid ${C.border}`,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={{ padding: '18px 24px', borderBottom: `1px solid ${C.border}` }}>
          {kicker && (
            <div style={{ fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.03em', marginBottom: 4 }}>
              {kicker}
            </div>
          )}
          <div style={{ fontFamily: orb, fontWeight: 700, fontSize: 14, color: C.text }}>{title}</div>
        </div>
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '20px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          {children}
        </div>
        {footer && (
          <div
            className="byk-wrap"
            style={{
              padding: '14px 24px',
              borderTop: `1px solid ${C.border}`,
              display: 'flex',
              gap: 10,
              justifyContent: 'flex-end',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

export function useToast() {
  const [toast, setToast] = useBriefly<{ msg: string; ok: boolean }>(3800)
  // Stable across renders, so screens can list it in hook dependencies.
  const flash = useCallback((msg: string, ok = true) => setToast({ msg, ok }), [setToast])
  const node = toast ? (
    <div
      role={toast.ok ? 'status' : 'alert'}
      style={{
        position: 'fixed',
        bottom: 24,
        insetInlineEnd: 24,
        zIndex: 100,
        maxWidth: 460,
        pointerEvents: 'none', // it lies over the buttons of a window: a click goes to the button
        background: toast.ok ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
        border: `1px solid ${toast.ok ? C.green : C.red}`,
        borderRadius: 8,
        padding: '10px 18px',
        fontFamily: mono,
        fontSize: 13,
        letterSpacing: '0.03em',
        color: toast.ok ? C.green : C.red,
      }}
    >
      {toast.ok ? '✓' : '✗'} {toast.msg}
    </div>
  ) : null
  return { flash, node }
}

export function errMsg(e: unknown): string {
  const m = errorText(e) || 'Something went wrong'
  return m.replace(/^DELETE_BLOCKED:\s*/, 'Blocked: ')
}

export const STATUS_COLORS: Record<string, string> = {
  PENDING: C.muted,
  IN_PROGRESS: C.blue,
  WAITING_EXTERNAL: C.amber,
  COMPLETED: C.green,
  SKIPPED: C.faint,
  BLOCKED: C.red,
}

/** On/off switch with an ON/OFF label. Set stopPropagation when it sits inside a clickable card header. */
export function Switch({
  on,
  onClick,
  label,
  disabled,
  stopPropagation,
}: {
  on: boolean
  onClick: () => void
  label: string
  disabled?: boolean
  stopPropagation?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={e => {
        if (stopPropagation) e.stopPropagation()
        onClick()
      }}
      disabled={disabled}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        background: 'none',
        border: 'none',
        padding: 0,
        cursor: disabled ? 'not-allowed' : 'pointer',
        flexShrink: 0,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <span
        style={{
          position: 'relative',
          width: 40,
          height: 22,
          borderRadius: 11,
          background: on ? C.blue : 'var(--byk-border, rgba(255,255,255,0.15))',
          transition: 'background .15s',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 3,
            insetInlineStart: on ? 21 : 3,
            width: 16,
            height: 16,
            borderRadius: 8,
            background: '#fff',
            transition: 'inset-inline-start .15s',
          }}
        />
      </span>
      <span style={{ fontFamily: mono, fontSize: 11, color: on ? C.blue : C.faint, minWidth: 28 }}>
        {on ? 'ON' : 'OFF'}
      </span>
    </button>
  )
}
