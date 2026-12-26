/** The look of the text of an e-mail while it is written. */
export const COMPOSE_CSS = `
        .byk-compose-body { outline: none; color: var(--byk-text); font-family: 'Poppins', sans-serif; font-size: 14px; line-height: 1.55; min-height: 230px; }
        .byk-compose-body p { margin: 0 0 8px; }
        .byk-compose-body blockquote { border-inline-start: 3px solid var(--byk-border); margin: 8px 0; padding-inline-start: 12px; color: var(--byk-sub); }
        .byk-compose-body a { color: #129AF1; }
        .byk-compose-body ul, .byk-compose-body ol { padding-inline-start: 22px; }
        .byk-compose-body p.is-editor-empty:first-child::before { content: attr(data-placeholder); color: var(--byk-dim); float: inline-start; height: 0; pointer-events: none; }
`
