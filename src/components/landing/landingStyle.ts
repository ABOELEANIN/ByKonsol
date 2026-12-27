/* Page styles. Sizes respond to the page's own width (container queries), so the editor's phone preview shows the real phone layout. */
export const CSS = `
.byk-land { container-type: inline-size; container-name: land; margin: 0; font-family: 'Exo 2', sans-serif; background: var(--bg); color: #F2F6FC; min-height: 100%; }
.byk-land svg { direction: ltr; }
.byk-land * { box-sizing: border-box; }
.byk-land a { color: var(--a1); }
.byk-land :focus-visible { outline: 2px solid var(--a1); outline-offset: 3px; }
.byk-land .gradient-bar { height: 4px; background: linear-gradient(90deg, var(--a1), var(--a2), var(--a3)); }
.byk-land .byk-nav { position: sticky; top: 0; z-index: 20; background: color-mix(in srgb, var(--bg) 92%, transparent); backdrop-filter: blur(12px); border-bottom: 1px solid #0E1420; display: flex; align-items: center; justify-content: space-between; padding: 0 48px; height: 64px; gap: 16px; }
.byk-land .byk-brand { flex: 0 1 330px; min-width: 48px; }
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
.byk-land .hero-title { font-family: 'Orbitron', sans-serif; font-weight: 900; font-size: 68px; line-height: 1.05; letter-spacing: -.02em; color: #F2F6FC; margin: 0 0 20px; max-width: 900px; overflow-wrap: anywhere; }
.byk-land .hero-title-gradient { background: linear-gradient(90deg, var(--a1), var(--a2), var(--a3)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; }
.byk-land .hero-sub { font-size: 18px; color: #94A3B8; max-width: 560px; line-height: 1.65; margin: 0 0 44px; }
.byk-land .hero-actions, .byk-land .cta-actions { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; justify-content: center; position: relative; }
.byk-land .btn-primary { background: linear-gradient(90deg, var(--a1), var(--a2)); color: var(--bg); border: 0; font-family: 'Orbitron', sans-serif; font-weight: 700; font-size: 12px; letter-spacing: .1em; padding: 15px 32px; min-height: 48px; border-radius: 4px; text-decoration: none; text-transform: uppercase; display: inline-flex; align-items: center; cursor: pointer; }
.byk-land .btn-ghost { border: 1px solid #334155; background: transparent; color: #94A3B8; font-weight: 600; font-size: 13px; letter-spacing: .05em; padding: 14px 28px; min-height: 48px; border-radius: 4px; text-decoration: none; text-transform: uppercase; display: inline-flex; align-items: center; cursor: pointer; font-family: 'Exo 2', sans-serif; }
.byk-land .btn-ghost:hover { border-color: var(--a1); color: var(--a1); }
.byk-land .lv-sec { position: relative; }
.byk-land .modules-section, .byk-land .features-section { padding: 80px 48px; max-width: 1200px; margin: 0 auto; }
.byk-land .section-label { font-family: 'Share Tech Mono', monospace; font-size: 12px; letter-spacing: .2em; color: var(--a1); text-transform: uppercase; margin: 0 0 12px; }
.byk-land .section-title { font-family: 'Orbitron', sans-serif; font-weight: 900; font-size: 36px; color: #F2F6FC; margin: 0 0 48px; letter-spacing: -.01em; }
.byk-land .modules-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 16px; }
.byk-land .module-card { background: color-mix(in srgb, var(--bg) 80%, #1a2238); border: 1px solid #0E1420; border-top: 3px solid var(--c); border-radius: 8px; padding: 32px; position: relative; }
.byk-land .module-code { font-family: 'Share Tech Mono', monospace; font-size: 12px; letter-spacing: .15em; margin-bottom: 12px; color: var(--c); }
.byk-land .module-name { font-family: 'Orbitron', sans-serif; font-weight: 700; font-size: 20px; color: #F2F6FC; margin: 0 0 10px; }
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
.byk-land .feature-title { font-family: 'Orbitron', sans-serif; font-weight: 700; font-size: 15px; color: #F2F6FC; margin: 0 0 10px; letter-spacing: .03em; }
.byk-land .feature-text { font-size: 15px; color: #94A3B8; line-height: 1.65; margin: 0; }
.byk-land .cta-section { padding: 100px 48px; text-align: center; overflow: hidden; }
.byk-land .cta-bg { position: absolute; inset: 0; background: radial-gradient(ellipse at center bottom, color-mix(in srgb, var(--a2) 12%, transparent) 0%, transparent 60%); pointer-events: none; }
.byk-land .cta-title { font-family: 'Orbitron', sans-serif; font-weight: 900; font-size: 48px; color: #F2F6FC; margin: 0 0 20px; position: relative; }
.byk-land .cta-sub { font-size: 17px; color: #94A3B8; margin: 0 0 44px; position: relative; }
.byk-land .footer { border-top: 1px solid #0E1420; padding: 40px 48px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.byk-land .footer-brand { width: min(330px, 100%); }
.byk-land .footer-copy { font-family: 'Share Tech Mono', monospace; font-size: 11px; letter-spacing: .14em; color: #64748B; text-transform: uppercase; }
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
.byk-land .lv-pencil { margin-inline-start: 10px; font-size: 12px; opacity: .55; }
.byk-land .lv-tools, .byk-land .lv-rail { font-family: 'Exo 2', sans-serif; display: flex; align-items: center; gap: 4px; background: #F2F6FC; color: #0F172A; border-radius: 8px; padding: 4px; box-shadow: 0 6px 20px rgba(0,0,0,.35); z-index: 15; }
.byk-land .lv-tools { position: absolute; top: -18px; inset-inline-end: 10px; opacity: 0; pointer-events: none; transition: opacity .12s; }
.byk-land article:hover > .lv-tools, .byk-land .cdz-card:hover > .lv-tools, .byk-land .lv-tools:focus-within { opacity: 1; pointer-events: auto; }
.byk-land .lv-tools button, .byk-land .lv-rail button { border: 0; background: transparent; color: #0F172A; min-width: 30px; height: 30px; border-radius: 6px; cursor: pointer; font-size: 14px; font-family: inherit; padding: 0 8px; }
.byk-land .lv-tools button:hover:not(:disabled), .byk-land .lv-rail button:hover:not(:disabled) { background: #E2E8F0; }
.byk-land .lv-tools button:disabled, .byk-land .lv-rail button:disabled { opacity: .3; cursor: default; }
.byk-land .lv-tools .lv-danger, .byk-land .lv-rail .lv-danger { color: #DC2626; }
.byk-land .lv-tools select { height: 30px; border: 1px solid #CBD5E1; border-radius: 6px; font-size: 12px; background: #fff; color: #0F172A; }
.byk-land .lv-swatches { display: flex; align-items: center; gap: 3px; padding: 0 4px; border-inline: 1px solid #CBD5E1; }
.byk-land .lv-swatches button { min-width: 18px !important; width: 18px; height: 18px !important; border-radius: 50% !important; padding: 0 !important; border: 2px solid #fff !important; box-shadow: 0 0 0 1px #CBD5E1; }
.byk-land .lv-swatches button.on { box-shadow: 0 0 0 2px #0F172A; }
.byk-land .lv-more { width: 18px; height: 18px; border-radius: 50%; border: 2px dashed #fff; box-shadow: 0 0 0 1px #94A3B8; cursor: pointer; position: relative; overflow: hidden; }
.byk-land .lv-more input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.byk-land .lv-rail { position: absolute; top: 10px; inset-inline-start: 10px; opacity: .2; transition: opacity .12s; font-size: 12px; }
.byk-land .lv-sec:hover > .lv-rail, .byk-land .lv-rail:focus-within { opacity: 1; }
.byk-land .lv-navlabel { display: flex; align-items: center; gap: 6px; padding: 0 6px; border-inline: 1px solid #CBD5E1; color: #475569; }
.byk-land .lv-navlabel input { width: 96px; height: 28px; border: 1px solid #CBD5E1; border-radius: 6px; padding: 0 6px; font-size: 12px; color: #0F172A; background: #fff; }
.byk-land .lv-add-card { border: 1.5px dashed #334155; background: transparent; color: #94A3B8; border-radius: 8px; min-height: 96px; cursor: pointer; font-family: 'Exo 2', sans-serif; font-size: 14px; font-weight: 600; }
.byk-land .lv-add-card:hover { border-color: var(--a1); color: var(--a1); }
.byk-land .lv-add-inline { border: 0; background: transparent; color: var(--a1); cursor: pointer; font-size: 13px; padding: 4px 0; font-family: inherit; }
.byk-land .lv-hidden { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin: 0 48px; padding: 12px 16px; border: 1px dashed #334155; border-radius: 8px; color: #64748B; font-size: 13px; }
.byk-land .lv-hidden button { border: 1px solid #334155; background: transparent; color: #CBD5E1; border-radius: 6px; padding: 8px 12px; cursor: pointer; font-family: inherit; }
.byk-land { --line:color-mix(in srgb,var(--a2) 19%,var(--bg) 75%); --muted:#b1c4d7; overflow-wrap:anywhere; font-family:'Exo 2',Arial,sans-serif }
.byk-land .gradient-bar {display:none}
.byk-land .byk-nav {min-height:76px;height:auto;padding:12px max(5cqw,(100cqw - 1260px)/2);border-color:var(--line)}
.byk-land .nav-links {gap:clamp(12px,2cqw,34px);flex-wrap:wrap;justify-content:end}
.byk-land .nav-links a,.byk-land .nav-links button,.byk-land .hero-actions>*,.byk-land .cta-actions>* {font:600 15px/1.3 'Exo 2',Arial,sans-serif;text-transform:none;letter-spacing:normal;border-radius:9px;justify-content:center}
.byk-land .nav-link,.byk-land .nav-login,.byk-land .btn-ghost {color:#d5e2ee}
.byk-land .nav-login {border:0;padding-inline:8px}
.byk-land .btn-primary,.byk-land .nav-cta {background:var(--a1);color:var(--bg)}
.byk-land .btn-primary:hover,.byk-land .nav-cta:hover {filter:brightness(1.13)}
.byk-land .btn-primary:after {content:'→';margin-inline-start:16px;font:22px/1 Arial}
.byk-land :dir(rtl).btn-primary:after {transform:scaleX(-1)}
.byk-land .menu-toggle {display:none}
.byk-land .hero {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.07fr);gap:4cqw;text-align:start;padding:clamp(56px,6cqw,96px) max(5cqw,(100cqw - 1260px)/2);min-height:0;background:radial-gradient(ellipse at 68% 48%,color-mix(in srgb,var(--a2) 14%,transparent),transparent 60%);border-bottom:1px solid var(--line)}
.byk-land .hero-grid {opacity:.55;mask-image:linear-gradient(transparent,black,transparent)}
.byk-land .hero-eyebrow,.byk-land .section-label {font:600 12px/1.5 'Exo 2',Arial,sans-serif;letter-spacing:.15em;display:flex;align-items:center;gap:12px}
.byk-land :is(.hero-eyebrow,.section-label):before {content:'';width:30px;height:2px;background:var(--a1)}
.byk-land .hero-title,.byk-land .section-title,.byk-land .cta-title,.byk-land .module-name,.byk-land .feature-title {font-family:Arial,sans-serif;letter-spacing:-.045em;font-weight:700}
.byk-land .hero-title {font-size:min(5.22cqw,74px);line-height:1.08;margin-bottom:24px}
.byk-land .hero-title-gradient {background-image:linear-gradient(105deg,var(--a1) 15%,var(--a2))}
.byk-land .hero-sub {font-size:clamp(17px,1.45cqw,21px);max-width:47ch;color:var(--muted);margin-bottom:32px;white-space:pre-line}
.byk-land .hero-actions {justify-content:start;gap:12px}
.byk-land .hero-actions>*,.byk-land .cta-actions>* {padding:15px 24px;font-size:16px}
.byk-land .console {border:1px solid color-mix(in srgb,var(--a2) 38%,var(--bg));border-radius:20px;background:linear-gradient(155deg,color-mix(in srgb,var(--a2) 12%,var(--bg)),var(--bg));box-shadow:0 24px 64px #0005,0 0 84px #0ea5e913;overflow:hidden}
.byk-land .console-head {display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:18px 4%;border-bottom:1px solid var(--line);font-size:16px}
.byk-land .console-head svg {color:var(--a1)}
.byk-land .console-head small {margin-inline-start:auto;color:var(--muted);font:12px monospace;border:1px solid var(--line);padding:4px 9px;border-radius:6px}
.byk-land .world {display:block;width:100%;background:radial-gradient(ellipse,color-mix(in srgb,var(--a2) 9%,transparent),transparent 75%)}
.byk-land .route {opacity:.56}
.byk-land .route.active {opacity:1;filter:drop-shadow(0 0 4px currentColor)}
.byk-land .trip {display:flex;align-items:center;width:100%;text-align:start;gap:12px;background:none;color:inherit;border:0;border-top:1px solid var(--line);padding:13px 4%;font:600 14px/1.35 'Exo 2',Arial,sans-serif;cursor:pointer}
.byk-land .trip[aria-pressed=true],.byk-land .trip:hover {background:color-mix(in srgb,var(--tone) 8%,transparent)}
.byk-land .trip:focus-visible {outline-offset:-4px}
.byk-land .trip svg {color:var(--tone);flex:none}
.byk-land .trip span:last-child {margin-inline-start:auto;font-size:12px;color:color-mix(in srgb,var(--tone) 70%,white);display:flex;align-items:center;gap:7px}
.byk-land .trip span:last-child:before {content:'';width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
.byk-land .lv-sec[id] {scroll-margin-top:100px}
.byk-land .modules-section,.byk-land .features-section,.byk-land .cdz-section {max-width:none;padding:64px max(5cqw,(100cqw - 1260px)/2)}
.byk-land .section-title {font-size:clamp(32px,3.3cqw,46px);margin-bottom:36px}
.byk-land .modules-grid {gap:22px}
.byk-land .module-card,.byk-land .feature-card,.byk-land .cdz-card {border:1px solid var(--line);border-radius:16px}
.byk-land .module-card {background:linear-gradient(120deg,color-mix(in srgb,var(--c) 10%,var(--bg)),var(--bg));border-block-start:2px solid var(--c)}
.byk-land .module-code {letter-spacing:.08em;color:color-mix(in srgb,var(--c) 75%,white)}
.byk-land .module-name,.byk-land .feature-title {font-size:23px;letter-spacing:-.02em}
.byk-land :is(.module-desc,.module-feature,.feature-text,.cdz-name,.cdz-sub,.cta-sub,.footer-copy) {color:var(--muted)}
.byk-land .cdz-grid {grid-template-columns:repeat(3,minmax(0,1fr));margin-top:30px}
.byk-land .cdz-name {font-size:15px;line-height:1.5}
.byk-land .cdz-sub {margin-top:-16px;max-width:70ch}
.byk-land .cta-sub {line-height:1.6;margin:0 auto 30px;max-width:55ch}
.byk-land .footer {padding:32px 5cqw 90px;border-color:var(--line)}
.byk-land :lang(ar),.byk-land :lang(hi) {letter-spacing:normal;line-height:1.5}
@container land (max-width:1240px) {
 .byk-land .menu-toggle {display:grid;place-items:center;width:44px;height:44px;border:1px solid var(--line);border-radius:9px;background:none;color:var(--a1);cursor:pointer}
 .byk-land .nav-links {display:none;position:absolute;inset-inline:0;top:100%;background:var(--bg);border-block-end:1px solid var(--line);padding:16px 5%;max-height:65dvh;overflow:auto;box-shadow:0 18px 32px #0006}
 .byk-land .menu-toggle[aria-expanded=true]+.nav-links {display:grid;justify-content:stretch}
 .byk-land .nav-links>* {display:flex;align-items:center;min-height:44px}
}
@container land (max-width:880px) {
 .byk-land .hero {grid-template-columns:minmax(0,610px);gap:40px;padding-block:44px}
 .byk-land .hero-title {font-size:min(10.3cqw,62px)}
 .byk-land .hero-eyebrow {font-size:11px;margin-bottom:16px}
 .byk-land .cdz-grid {grid-template-columns:repeat(2,minmax(0,1fr))}
 .byk-land .feature-card,.byk-land .module-card {padding:22px}
}
@container land (max-width:500px) {
 .byk-land .byk-nav {padding-inline:12px;gap:8px}
 .byk-land .trip {font-size:12px;gap:7px}
 .byk-land .trip span:last-child {font-size:11px}
 .byk-land .hero-actions>* {padding:13px 12px;font-size:14px;flex:1 1 130px}
 .byk-land .console-head {font-size:14px;gap:6px}
 .byk-land .console-head small {font-size:10px}
 .byk-land .cdz-grid {grid-template-columns:1fr}
}

.byk-land .gradient-bar{display:block;position:sticky;top:0;height:3px;z-index:22;transform-origin:left;transform:scaleX(var(--read,0))}
.byk-land:dir(rtl) .gradient-bar{transform-origin:right}
.byk-land .hero{padding-block:clamp(42px,4.7cqw,76px)}
.byk-land .hero-grid{opacity:.85}
.byk-land .console-head{padding-block:12px}
.byk-land .motion{border:1px solid var(--line);border-radius:6px;background:none;color:var(--a1);width:34px;height:34px;cursor:pointer}
.byk-land .world{background-size:100% 100%,10% 20%,10% 20%;background-image:radial-gradient(ellipse,#0ea5e91a,transparent 75%),linear-gradient(#ffffff06 1px,transparent 1px),linear-gradient(90deg,#ffffff06 1px,transparent 1px)}
.byk-land .journey{display:grid;grid-template-columns:1fr 1.35fr 1fr 1fr;align-items:center;gap:10px;padding:14px 4%;background:#ffffff05;border-top:1px solid var(--line);font-size:12px;color:var(--muted)}
.byk-land .journey b{display:block;font-size:14px;margin-top:5px;color:#eff6ff}
.byk-land .progress{font:600 14px monospace;color:var(--a1)}
.byk-land .progress i{display:block;height:5px;margin-block-start:7px;border-radius:8px;background:linear-gradient(calc(90deg * var(--byk-flip, 1)),var(--a1) var(--pct),var(--line) var(--pct))}
.byk-land .switches{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:22px}
.byk-land .switches button,.byk-land .inputs button{font-family:inherit;font-size:15px;font-weight:600;background:transparent;color:var(--muted);border:1px solid #33495d;border-radius:9px;padding:12px 22px;min-height:46px;cursor:pointer}
.byk-land .switches button[aria-pressed=true]{background:var(--a1);color:var(--bg);border-color:var(--a1)}
.byk-land .switches button:hover,.byk-land .inputs button:hover{border-color:var(--a1)}
.byk-land .modules-grid{display:block}
.byk-land .module-card,.byk-land .lab{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5cqw;align-items:center}
.byk-land .module-card{align-items:start;grid-template-rows:auto auto auto 1fr;padding:clamp(20px,3.3cqw,48px);row-gap:0}
.byk-land .module-card>*{grid-column:1}
.byk-land .module-card .workflow{grid-column:2;grid-row:1/5;border-inline-start:1px solid var(--line);padding-inline-start:4cqw}
.byk-land .module-feature{font-size:16px;line-height:1.65}
.byk-land .module-name{font-size:clamp(27px,2.5cqw,35px)}
.byk-land .workflow h4{font-size:20px;line-height:1.35;margin:0 0 18px}
.byk-land details{border-block-start:1px solid var(--line)}
.byk-land summary{display:flex;align-items:center;gap:12px;cursor:pointer;list-style:none;font-weight:600;padding-block:14px;line-height:1.5}
.byk-land summary::-webkit-details-marker{display:none}
.byk-land summary:after{content:'+';margin-inline-start:auto;color:var(--a1);font:22px monospace}
.byk-land details[open]>summary:after{content:'−'}
.byk-land summary b{color:var(--a1);font:14px monospace}
.byk-land details p,.byk-land .lab p:not(.section-label){margin:0 0 18px;font-size:16px;line-height:1.65;color:var(--muted)}
.byk-land .finder{display:flex;align-items:end;gap:20px;margin-top:28px}
.byk-land :is(.finder,.inputs,.topic) label,.byk-land .topic{display:grid;gap:8px;font-size:14px;color:var(--muted);font-weight:600}
.byk-land .finder label{width:min(400px,75%)}
.byk-land .finder output{padding-block:14px;font:15px monospace;color:var(--a1)}
.byk-land :is(.finder,.inputs,.topic) :is(input,select){font:inherit;font-size:16px;border-radius:8px;background:var(--bg);color:#ecf6ff;padding:12px;border:1px solid #385069;width:100%;min-width:0;box-sizing:border-box;color-scheme:dark}
.byk-land .cdz-grid{align-items:start;margin-top:20px}
.byk-land .cdz-card{padding:0 18px}
.byk-land .cdz-card summary{display:grid;grid-template-columns:1fr auto;gap:4px;min-height:114px}
.byk-land .cdz-card summary:after{grid-column:2;grid-row:1/3}
.byk-land .cdz-card p{font-size:15px}
.byk-land details[open].cdz-card,.byk-land .cdz-card:hover,.byk-land .feature-card:hover{border-color:var(--a1)}
.byk-land .lab,.byk-land .faq{padding:66px max(5cqw,(100cqw - 1260px)/2);border-block-end:1px solid var(--line)}
.byk-land .lab .section-title{margin-bottom:16px}
.byk-land .inputs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:end}
.byk-land .result{background:linear-gradient(140deg,#2dd4bf12,#0ea5e908);border:1px solid var(--line);border-radius:20px;padding:clamp(22px,3.5cqw,54px);font-variant-numeric:tabular-nums}
.byk-land .result strong{display:block;font-size:clamp(36px,4.5cqw,70px);color:var(--a1);letter-spacing:-.04em}
.byk-land .bar{display:flex;gap:2px;border-radius:6px;overflow:hidden;margin-block:24px;height:12px}
.byk-land .amount,.byk-land .total{display:flex;align-items:center;gap:10px;padding-block:9px;color:var(--muted)}
.byk-land .result b{margin-inline-start:auto;color:#ecf6ff}
.byk-land .amount:before{content:'';width:10px;height:10px;border-radius:3px;background:var(--tone);flex:none}
.byk-land .bar i{background:var(--tone)}
.byk-land :is(.amount,.bar i):nth-of-type(1){--tone:var(--a1)}
.byk-land .amount:nth-of-type(2),.byk-land .bar i:nth-child(1){--tone:var(--a1)}
.byk-land .amount:nth-of-type(3),.byk-land .bar i:nth-child(2){--tone:var(--a2)}
.byk-land .amount:nth-of-type(4),.byk-land .bar i:nth-child(3){--tone:var(--a3)}
.byk-land .amount:nth-of-type(5),.byk-land .bar i:nth-child(4){--tone:#fbbf24}
.byk-land .total{margin-top:12px;border-top:1px solid var(--line);padding-top:22px}
.byk-land .faq{background:#0ea5e907}
.byk-land .faq summary{font-size:19px;padding-block:22px}
.byk-land .faq p{max-width:76ch}
.byk-land .topic{max-width:340px;text-align:start;margin:0 auto 24px;position:relative}
.byk-land .route-flow{opacity:0}
.byk-land .route.active .route-flow{opacity:1}
@media(prefers-reduced-motion:no-preference){
 .byk-land :is(.trip,.feature-card,.btn-primary,.btn-ghost,.cdz-card,.route,.nav-cta,.bar i){transition:transform .22s,background-color .22s,border-color .22s,opacity .24s,width .3s}
 .byk-land :is(.btn-primary,.btn-ghost,.feature-card,.nav-cta):hover{transform:translateY(-3px)}
 .byk-land .console:not(.paused) .route.active .route-flow{animation:bykRoute 2s linear infinite}
 .byk-land .console:not(.paused) .route.active circle[r="11"]{animation:bykPulse 2s ease-in-out infinite}
 .byk-land .journey,.byk-land .module-card,.byk-land details[open] p{animation:bykAppear .32s ease-out}
 @keyframes bykRoute{to{stroke-dashoffset:-60}}
 @keyframes bykPulse{50%{opacity:.6;r:14px}}
 @keyframes bykAppear{from{opacity:.3;transform:translateY(5px)}}
}
@media(prefers-reduced-motion:reduce){.byk-land .motion{display:none}}
@container land (max-width:800px){
 .byk-land .module-card,.byk-land .lab{grid-template-columns:minmax(0,1fr)}
 .byk-land .module-card .workflow{grid-area:auto;border:0;border-block-start:1px solid var(--line);margin-top:24px;padding:24px 0 0}
 .byk-land .switches{display:grid;grid-template-columns:repeat(2,1fr)}
 .byk-land .switches button{padding:10px}
}
@container land (max-width:530px){
 .byk-land .journey{grid-template-columns:1fr 1fr}
 .byk-land .console-head{font-size:13px}
 .byk-land .console-head svg{display:none}
 .byk-land .inputs button{padding:8px}
 .byk-land .cdz-card summary{min-height:88px}
 .byk-land .hero{padding-block:38px}
}
.byk-land .module-card .workflow{align-self:stretch}
.byk-land .nav-links{gap:clamp(10px,1.45cqw,24px)}
.byk-land .nav-links a.nav-link{font-size:14px}
@container land (max-width:800px){.byk-land .module-card{grid-template-rows:auto}}

.byk-land .studio{padding:60px max(5cqw,(100cqw - 1260px)/2);background:linear-gradient(180deg,#0ea5e909,transparent);color-scheme:dark}
.byk-land .studio .section-title{margin-bottom:12px}
.byk-land .studio :is(.intro,.local,.work p,.notice){color:var(--muted);line-height:1.55;margin:0 0 24px;max-width:72ch}
.byk-land .studio p.local{font-size:13px;margin:14px 0 0}
.byk-land .studio form + button{margin-block-start:16px}
.byk-land .desk{border-radius:18px;border:1px solid #244457;background:color-mix(in srgb,var(--bg) 95%,var(--a2));box-shadow:0 18px 44px #0002}
.byk-land .desk :is(button,input,select,textarea){box-sizing:border-box;max-width:100%;border:1px solid #335269;color:inherit;background:var(--bg);padding:10px 12px;font:inherit;border-radius:8px;min-height:44px;min-width:0}
.byk-land .desk :is(input,select,textarea){width:100%;color:#eef7ff;font-size:16px}
.byk-land .desk button{cursor:pointer;font-size:14px;font-weight:600}
.byk-land .desk button:hover{border-color:var(--a1)}
.byk-land .desk button:disabled{opacity:.35;cursor:default}
.byk-land .desk button.solid{background:var(--a1);color:var(--bg);border-color:transparent}
.byk-land .desk :is(.statusline,.row,.actions,.entry,.pair){display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.byk-land .desk .statusline{padding:14px 2cqw;color:var(--muted);font-size:14px}
.byk-land .statusline b{color:var(--a1);font:700 16px monospace}
.byk-land .statusline button{margin-inline-start:auto;background:transparent}
.byk-land .desk .meter{height:4px;background:#1a3647}
.byk-land .meter i{display:block;background:linear-gradient(90deg,var(--a2),var(--a1));height:100%}
.byk-land .deskbody{display:grid;grid-template-columns:235px minmax(0,1fr)}
.byk-land .desk .tools{display:grid;gap:6px;align-content:start;padding:18px 12px;border-inline-end:1px solid var(--line)}
.byk-land .tools button{display:flex;align-items:center;text-align:start;gap:12px;min-height:54px;background:transparent;border-color:transparent;color:var(--muted)}
.byk-land .tools button[aria-pressed=true]{color:var(--a1);background:#2dd4bf10;border-color:#2dd4bf55}
.byk-land .tools svg{flex:none}
.byk-land .work{padding:clamp(18px,2.5cqw,38px);min-width:0}
.byk-land .work h3{font:700 25px/1.22 Arial,sans-serif;letter-spacing:-.03em;margin:0 0 8px}
.byk-land .work h4{font-size:17px;margin:22px 0 12px}
.byk-land .work .entry{position:relative;border:1px solid #244457;border-radius:12px;padding:14px;margin:10px 0;background:#04101a88}
.byk-land .work .entry+.entry:before{content:'';position:absolute;inset-inline-start:32px;top:-11px;height:10px;width:2px;background:var(--a2)}
.byk-land .work .num{display:grid;place-items:center;width:36px;height:36px;border:1px solid #2dd4bf55;color:var(--a1);background:#2dd4bf12;border-radius:50%;font:15px monospace}
.byk-land .work .grow{flex:1 1 175px;min-width:0}
.byk-land .work small{display:block;color:var(--muted);margin-top:5px;font-size:13px}
.byk-land .work .actions{gap:6px}
.byk-land .work .actions button{min-width:42px;padding:8px}
.byk-land .work .row{align-items:end;margin-block:14px}
.byk-land .work label{display:grid;gap:7px;min-width:0;flex:1 1 140px;font-size:14px;color:var(--muted)}
.byk-land .work .pair>label{margin:5px 0}
.byk-land .work .sheet{overflow-x:auto;margin-top:18px;border:1px solid #26485d;border-radius:10px}
.byk-land .work table{border-collapse:collapse;width:100%;text-align:start}
.byk-land .work :is(td,th){padding:8px;text-align:start;border-bottom:1px solid var(--line);min-width:158px}
.byk-land .work th{font-size:14px;color:var(--a1);background:#2dd4bf09}
.byk-land .work td:last-child,.byk-land .work th:last-child{min-width:70px}
.byk-land .work .sheet input{background:transparent;border-color:transparent}
.byk-land .work .sheet input:hover{border-color:var(--line)}
.byk-land .desk .notice{margin:0;max-width:none;padding:14px 3%;font-size:14px;color:var(--a1);border-top:1px solid var(--line)}
.byk-land .work textarea{font:14px/1.6 monospace;resize:vertical}
.byk-land .work .flag{color:var(--a1);font-size:14px}
@container land (max-width:920px){
 .byk-land .deskbody{grid-template-columns:minmax(0,1fr)}
 .byk-land .desk .tools{grid-template-columns:repeat(3,minmax(0,1fr));border-inline-end:0;border-bottom:1px solid var(--line);padding:10px}
 .byk-land .tools button{gap:6px;justify-content:center;text-align:center;padding:7px}
}
@container land (max-width:560px){
 .byk-land .studio{padding:38px 4cqw}
 .byk-land .desk .statusline{padding:10px;gap:6px;font-size:12px}
 .byk-land .statusline b{font-size:13px}
 .byk-land .statusline button{font-size:12px;padding:6px}
 .byk-land .desk .tools{grid-template-columns:1fr 1fr;gap:4px}
 .byk-land .tools button{font-size:13px;min-height:44px}
 .byk-land .tools button:last-child{grid-column:1/-1}
 .byk-land .work .entry{padding:10px}
 .byk-land .work .actions{width:100%;justify-content:end}
 .byk-land .work .row>*{flex:1 1 100%}
 .byk-land .work .grow{flex-basis:125px}
 .byk-land .work{padding:14px}
 .byk-land .work .pair{display:grid;grid-template-columns:minmax(0,1fr);width:100%;gap:0}
}

.byk-land .desk{scroll-margin-top:90px}
 .byk-land .hero-title{font-size:min(4.95cqw,69px);text-wrap:balance;line-height:1.08}
.byk-land .hero-title-gradient{color:var(--a1);background-image:linear-gradient(110deg,var(--a1),var(--a2))}
.byk-land .cta-actions{flex-direction:row-reverse}
@container land (max-width:880px){.byk-land .hero-title{font-size:min(10.6cqw,61px)}}
@container land (max-width:500px){.byk-land .hero-actions .btn-primary,.byk-land .hero-actions .btn-ghost{flex:1 1 100%;font-size:16px}.byk-land .cta-actions{flex-direction:column-reverse}}

.byk-land.is-editing .modules-grid{gap:24px;display:grid;grid-template-columns:minmax(0,1fr)}
.byk-land.is-editing .module-card,.byk-land .module-card.plain{display:block}
.byk-land.is-editing .module-card .workflow{padding:18px 0;border:none}
.byk-land .hero-title :lang(ar){letter-spacing:normal}
.byk-land .hero-title:lang(ar),.byk-land .hero-title:lang(hi){line-height:1.45}
.byk-land .studio .work .row,.byk-land .studio .work .entry{min-width:0}
.byk-land .studio .work form{margin:0}
.byk-land .desk .work .pair{width:100%}
.byk-land .desk .work .sheet{max-width:100%}
.byk-land .tools button{overflow-wrap:anywhere}
.byk-land .byk-nav{inset-block-start:0}
.byk-land:dir(rtl) .trip span:first-of-type{unicode-bidi:isolate}

.byk-land .v6-link{display:inline-flex;align-items:center;min-height:44px;gap:10px;margin-block-start:12px;font-weight:600;text-decoration:underline;text-underline-offset:5px}
.byk-land .v6-link:after{content:'↓'}
.byk-land .v6-board{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2.15fr);margin-block:30px 44px;border:1px solid var(--line);border-radius:18px;background:var(--bg);overflow:hidden}
.byk-land .v6-board>div{padding:clamp(18px,2.2cqw,34px);min-width:0}
.byk-land .v6-ports{background:linear-gradient(145deg,color-mix(in srgb,var(--a2) 15%,var(--bg)),var(--bg));border-inline-end:1px solid var(--line)}
.byk-land .v6-board h3,.byk-land .v6-heading{font:700 clamp(22px,2cqw,30px)/1.22 Arial,sans-serif;margin:0 0 14px}
.byk-land .v6-board p:not(.section-label),.byk-land .v6-board legend{color:var(--muted);line-height:1.55;font-size:15px;margin:0 0 12px}
.byk-land .v6-board fieldset{margin:0;border:none;min-width:0;padding:0}
.byk-land .v6-options,.byk-land .v6-figures,.byk-land .v6-port{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.byk-land .v6-options label{display:flex;align-items:center;gap:7px;border:1px solid var(--line);border-radius:9px;min-height:44px;padding:8px 14px;cursor:pointer}
.byk-land .v6-options input{accent-color:var(--a1);margin:0}
.byk-land .v6-options label:has(:checked){color:var(--a1);border-color:currentColor;background:color-mix(in srgb,var(--a1) 7%,transparent)}
.byk-land .v6-port{margin-block-start:20px;padding-block-start:20px;border-block-start:1px solid var(--line);color:var(--muted)}
.byk-land .v6-port b{font:700 18px monospace;color:var(--a1);width:48px}
.byk-land .v6-board strong{display:block;font-size:19px;margin-block-start:5px;color:white}
.byk-land .v6-figures{margin-block:18px;color:var(--muted);font-size:14px}
.byk-land .v6-figures>div{flex:1 1 170px;background:color-mix(in srgb,var(--a2) 10%,var(--bg));padding:15px;border-radius:10px}
.byk-land .v6-figures strong{width:fit-content}
.byk-land .v6-figures>div:last-child strong{color:var(--a1)}
.byk-land .v6-sheet{overflow:auto;font-size:14px;margin-block-end:15px}
.byk-land .v6-sheet table{width:100%;font-variant-numeric:tabular-nums;border-collapse:collapse}
.byk-land .v6-sheet caption{text-align:start;font-weight:700;margin-block-end:12px}
.byk-land .v6-sheet :is(td,th){text-align:end;white-space:nowrap;padding:12px 8px;border-block-end:1px solid var(--line)}
.byk-land:dir(rtl) .v6-sheet td{text-align:left}
.byk-land .v6-sheet th:first-child{position:sticky;inset-inline-start:0;text-align:start;background:var(--bg)}
.byk-land .v6-sheet tbody tr:last-child{color:var(--a1);font-weight:bold}
.byk-land .v6-board .v6-note:not(.section-label){font-size:13px;margin:0}
.byk-land .v6-ports:has([value="POD"]:checked) [data-mode="POL"],
.byk-land .v6-ports:has([value="POL"]:checked) [data-mode="POD"],
.byk-land .v6-finance:has([value="1"]:checked) .v6-period:not([data-month="1"]),
.byk-land .v6-finance:has([value="3"]:checked) .v6-period:not([data-month="3"]),
.byk-land .v6-finance:has([value="6"]:checked) .v6-period:not([data-month="6"]){display:none}
@container land (max-width:1000px){
 .byk-land .v6-board{grid-template-columns:minmax(0,1fr)}
 .byk-land .v6-ports{border-inline-end:none;border-block-end:1px solid var(--line)}
}

.byk-land .pricing{padding:66px max(5cqw,(100cqw - 1260px)/2);border-block-end:1px solid var(--line)}
.byk-land .prices{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.35fr);gap:22px}
.byk-land .price-card{border:1px solid var(--line);border-block-start:2px solid var(--a2);border-radius:16px;padding:clamp(20px,2.8cqw,40px);background:linear-gradient(140deg,color-mix(in srgb,var(--a2) 9%,var(--bg)),var(--bg));display:flex;flex-direction:column;min-width:0}
.byk-land .price-card.free{border-block-start-color:#22c55e;background:linear-gradient(140deg,color-mix(in srgb,#22c55e 9%,var(--bg)),var(--bg))}
.byk-land .price-card h3{font:600 19px/1.4 'Exo 2',Arial,sans-serif;margin:0 0 6px}
.byk-land .price-card p{margin:0 0 20px;font-size:16px;line-height:1.6;color:var(--muted)}
.byk-land .price-card .price{font:700 clamp(34px,3.6cqw,50px)/1.2 Arial,sans-serif;color:#F2F6FC;margin-block-end:12px}
.byk-land .price-card.free .price{color:#4ade80}
.byk-land .price small{font:600 18px 'Exo 2',Arial,sans-serif;color:var(--muted)}
.byk-land .price-card .price-more{color:#F2F6FC;font-weight:600;margin-block-end:4px}
.byk-land :is(.price-fees,.price-modules){list-style:none;margin:0 0 22px;padding:0}
.byk-land .price-fees li{display:grid;grid-template-columns:76px minmax(0,1fr);gap:12px;align-items:baseline;padding-block:10px;border-block-end:1px solid var(--line);font-size:16px;line-height:1.5;color:var(--muted)}
.byk-land .price-fees bdi{font-weight:700;font-size:18px;color:#F2F6FC;font-variant-numeric:tabular-nums;text-align:start}
.byk-land:dir(rtl) .price-fees bdi{text-align:right}
.byk-land .price-modules{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(230px,100%),1fr));gap:8px 18px;font-size:14px;line-height:1.45;color:var(--muted)}
.byk-land .price-modules li{display:grid;grid-template-columns:36px minmax(0,1fr);gap:8px;align-items:baseline}
.byk-land .price-modules b{font:600 13px monospace;color:#F2F6FC}
.byk-land .free .price-modules{font-size:16px;gap:12px}
.byk-land .price-card .price-note{font-size:14px;margin:auto 0 0}
@container land (max-width:800px){.byk-land .prices{grid-template-columns:minmax(0,1fr)}}
.byk-land .pricing .section-title{margin-bottom:20px}
@container land (min-width:1240.1px) and (max-width:1420px){.byk-land .nav-links{gap:10px;flex-wrap:nowrap}.byk-land .nav-links a.nav-link{font-size:13px;white-space:nowrap}.byk-land .nav-links :is(.nav-cta,.nav-login){font-size:14px;white-space:nowrap}.byk-land .nav-links .nav-cta{padding-inline:14px}}
.byk-land .raas{display:inline-block;margin:0 0 12px;padding:9px 18px;border:1px solid var(--a1);border-radius:9px;background:color-mix(in srgb,var(--a1) 12%,transparent);font-weight:700;font-size:18px;line-height:1.4;color:#F2F6FC}
.byk-land .raas-text{margin:0 0 30px;max-width:70ch;font-size:16px;line-height:1.65;color:var(--muted)}
`
