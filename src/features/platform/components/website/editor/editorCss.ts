/** The look of the website editor (/platform/website). */
export const EDITOR_CSS = `
.we { display: flex; flex-direction: column; min-height: 100%; font-family: 'Poppins', sans-serif; color: var(--byk-text); }
.we-bar { position: sticky; top: 0; z-index: 40; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 10px 16px; background: var(--byk-surface); border-bottom: 1px solid var(--byk-border); }
.we-title { display: flex; flex-direction: column; margin-inline-end: 8px; min-width: 150px; }
.we-title strong { font-size: 15px; }
.we-title span { font-size: 12px; color: var(--byk-sub); }
.we-bar button, .we-link { font-family: inherit; font-size: 13px; font-weight: 600; min-height: 36px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--byk-muted); background: transparent; color: var(--byk-text); cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; }
.we-bar button:disabled { opacity: .4; cursor: default; }
.we-bar button:hover:not(:disabled), .we-link:hover { border-color: #38BDF8; }
.we-group { display: flex; gap: 6px; }
.we-seg { display: flex; border: 1px solid var(--byk-muted); border-radius: 8px; overflow: hidden; }
.we-seg button { border: 0 !important; border-radius: 0 !important; }
.we-seg button[aria-pressed="true"] { background: var(--byk-text); color: var(--byk-bg); }
.we-spacer { flex: 1; }
.we .we-primary { background: #38BDF8; border-color: #38BDF8; color: #06080D; }
.we .we-primary:disabled { background: transparent; color: var(--byk-sub); border-color: var(--byk-muted); }
.we .we-quiet { border-color: transparent; }
.we-note { margin: 10px 16px 0; padding: 10px 14px; border-radius: 8px; background: rgba(34,197,94,.12); border: 1px solid rgba(34,197,94,.4); font-size: 14px; }
.we-note.bad { background: rgba(239,68,68,.12); border-color: rgba(239,68,68,.45); }
.we-help { margin: 12px 16px 0; font-size: 13px; color: var(--byk-sub); max-width: 78ch; }
.we-panel { position: sticky; top: 58px; z-index: 39; margin: 0 16px; padding: 16px 18px; background: var(--byk-surface); border: 1px solid var(--byk-border); border-top: 0; border-radius: 0 0 10px 10px; box-shadow: 0 16px 30px rgba(0,0,0,.25); display: flex; flex-direction: column; gap: 12px; max-width: 640px; }
.we-panel h3 { margin: 6px 0 0; font-size: 13px; font-weight: 700; color: var(--byk-sub); }
.we-presets { display: flex; flex-wrap: wrap; gap: 8px; }
.we-presets button { display: flex; align-items: center; gap: 8px; border: 1px solid var(--byk-muted); background: transparent; color: var(--byk-text); border-radius: 8px; padding: 6px 10px 6px 6px; cursor: pointer; font-family: inherit; font-size: 13px; min-height: 40px; }
.we-presets button.on { border-color: #38BDF8; box-shadow: 0 0 0 1px #38BDF8; }
.we-chips { display: flex; gap: 3px; padding: 5px; border-radius: 6px; }
.we-chips i { width: 12px; height: 12px; border-radius: 50%; display: block; }
.we-colors { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 8px; }
.we-colors label { display: flex; align-items: center; gap: 10px; font-size: 14px; }
.we-colors input { width: 40px; height: 32px; border: 1px solid var(--byk-muted); border-radius: 6px; background: transparent; padding: 2px; cursor: pointer; }
.we-field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--byk-sub); }
.we-check { display: flex; align-items: center; gap: 8px; font-size: 14px; color: var(--byk-text); margin-bottom: 10px; }
.we-field textarea { font-family: inherit; font-size: 14px; padding: 9px 10px; border-radius: 8px; border: 1px solid var(--byk-muted); background: var(--byk-bg); color: var(--byk-text); resize: vertical; }
.we-assist .we-field { margin-bottom: 10px; }
.we-logs { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; max-height: 420px; overflow-y: auto; }
.we-log { border: 1px solid var(--byk-muted); border-radius: 8px; padding: 10px 12px; }
.we-log.suspicious { border-color: #EF4444; }
.we-log.done { opacity: .6; }
.we-log-meta { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; color: var(--byk-sub); }
.we-log-q { margin: 6px 0 2px; font-size: 14px; color: var(--byk-text); white-space: pre-wrap; overflow-wrap: anywhere; }
.we-log-r, .we-log-a { margin: 2px 0; font-size: 13px; color: var(--byk-sub); white-space: pre-wrap; }
.we-hint { margin: 0 0 8px; font-size: 13px; color: var(--byk-sub); line-height: 1.5; }
.we-tabprev { display: inline-flex; align-items: center; gap: 8px; max-width: 260px; padding: 7px 14px; margin-bottom: 10px; border-radius: 8px 8px 0 0; background: var(--byk-bg); border: 1px solid var(--byk-muted); border-bottom: none; font-size: 13px; color: var(--byk-text); }
.we-tabprev img { width: 16px; height: 16px; flex-shrink: 0; }
.we-tabprev span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.we-iconrow { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 10px; }
.we-upload { position: relative; display: inline-flex; align-items: center; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--byk-muted); font-size: 13px; color: var(--byk-text); cursor: pointer; }
.we-upload input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.we-upload:focus-within { outline: 2px solid var(--byk-text); outline-offset: 2px; }
.we-field input, .we-pop select, .we-pop fieldset > input { font-family: inherit; font-size: 15px; padding: 9px 10px; border-radius: 8px; border: 1px solid var(--byk-muted); background: var(--byk-bg); color: var(--byk-text); }
.we-types { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 8px; }
.we-types button { text-align: start; display: flex; flex-direction: column; gap: 2px; padding: 12px; border-radius: 8px; border: 1px solid var(--byk-muted); background: transparent; color: var(--byk-text); cursor: pointer; font-family: inherit; }
.we-types button:hover { border-color: #38BDF8; }
.we-types strong { font-size: 14px; }
.we-types span { font-size: 12px; color: var(--byk-sub); }
.we-pop { position: fixed; z-index: 90; width: 340px; max-width: calc(100vw - 16px); background: var(--byk-surface); color: var(--byk-text); border: 1px solid var(--byk-muted); border-radius: 12px; box-shadow: 0 20px 40px rgba(0,0,0,.4); padding: 16px; display: flex; flex-direction: column; gap: 14px; font-family: 'Poppins', sans-serif; }
.we-pop fieldset { border: 0; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; font-size: 14px; }
.we-pop legend { font-size: 13px; color: var(--byk-sub); margin-bottom: 6px; }
.we-pop fieldset label { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.we-pop-actions { display: flex; justify-content: flex-end; gap: 8px; }
.we-pop-actions button { font-family: inherit; font-size: 13px; font-weight: 600; min-height: 36px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--byk-muted); background: transparent; color: var(--byk-text); cursor: pointer; }
.we-pop-actions .we-primary:disabled { opacity: .5; }
.we-stage { padding: 16px; flex: 1; }
.we-frame { border: 1px solid var(--byk-border); border-radius: 10px; overflow: hidden; margin: 0 auto; background: #06080D; }
.we-stage.phone .we-frame { width: 390px; max-width: 100%; border-radius: 28px; border: 10px solid #1E293B; }
.we :focus-visible { outline: 2px solid #38BDF8; outline-offset: 2px; }
@media (max-width: 768px) { .we-stage { padding: 8px; } .we-panel { margin: 0 8px; } .we-types, .we-colors { grid-template-columns: minmax(0,1fr); } }
`
