import { mono, exo, C } from '@/shared/ui/kit'

/** How the text of a document, a slide and the printed slides look. */
export const DOCS_CSS = `
.byk-doc{font-family:${exo};font-size:14px;line-height:1.65;color:${C.text}}
.byk-doc p{margin:0 0 10px}
.byk-doc ul,.byk-doc ol{margin:0 0 10px;padding-inline-start:22px}
.byk-doc li{margin:2px 0}
.byk-doc a{color:${C.blue}}
.byk-doc code{font-family:${mono};font-size:12px;background:rgba(148,163,184,0.12);padding:1px 4px;border-radius:3px}
.byk-doc table{border-collapse:collapse;width:100%;margin:6px 0 12px;font-size:13px;display:block;overflow-x:auto}
.byk-doc th,.byk-doc td{border:1px solid ${C.border};padding:6px 8px;text-align:start;vertical-align:top}
.byk-doc th{background:rgba(18,154,241,0.08);font-weight:700}
.byk-doc h4,.byk-doc h5{margin:10px 0 6px}
.byk-doc em{color:${C.muted}}
.byk-doc img,.byk-doc svg{max-width:100%;height:auto}
.ig-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:8px 0 14px}
.ig-stat{border:1px solid ${C.border};border-radius:10px;padding:12px 14px;background:rgba(18,154,241,0.06)}
.ig-stat b{display:block;font-family:${mono};font-size:26px;line-height:1.2;color:${C.blue}}
.ig-stat span{font-size:12px;color:${C.muted}}
.byk-doc ol.ig-steps{list-style:none;counter-reset:igs;padding:0;margin:8px 0 14px}
.ig-steps li{counter-increment:igs;position:relative;padding-block:8px;padding-inline:48px 12px;margin:0 0 8px;border:1px solid ${C.border};border-radius:8px}
.ig-steps li::before{content:counter(igs);position:absolute;inset-inline-start:10px;top:8px;width:26px;height:26px;border-radius:50%;background:${C.blue};color:#04101A;font-weight:800;text-align:center;line-height:26px;font-family:${mono}}
.ig-flow{display:flex;flex-wrap:wrap;align-items:center;gap:6px 30px;margin:8px 0 14px}
.ig-flow>span{position:relative;border:1px solid ${C.blue};border-radius:20px;padding:6px 14px;font-weight:600;background:rgba(18,154,241,0.08)}
.ig-flow>span:not(:last-child)::after{content:'→';position:absolute;inset-inline-end:-22px;top:50%;transform:translateY(-50%) scaleX(var(--byk-flip,1));color:${C.faint};font-weight:700}
.ig-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin:8px 0 14px}
.ig-card{border:1px solid ${C.border};border-top:3px solid ${C.blue};border-radius:8px;padding:10px 12px;background:rgba(148,163,184,0.04)}
.ig-card h5{margin:0 0 6px;font-size:14px}
.ig-card p:last-child{margin-bottom:0}
.ig-callout{border-inline-start:4px solid ${C.blue};background:rgba(18,154,241,0.08);padding:10px 14px;border-radius:6px;margin:8px 0 14px}
.ig-callout.ig-tip{border-inline-start-color:#22C55E;background:rgba(34,197,94,0.08)}
.ig-callout.ig-warn{border-inline-start-color:#FBBF24;background:rgba(251,191,36,0.08)}
.ig-bars{margin:8px 0 14px}
.ig-bar{display:grid;grid-template-columns:minmax(90px,180px) 1fr 56px;gap:10px;align-items:center;margin:5px 0;font-size:13px}
.ig-bar i{display:block;height:10px;border-radius:5px;background:linear-gradient(90deg,${C.blue} calc(var(--v,0) * 1%),rgba(148,163,184,0.15) 0)}
.ig-bar b{font-family:${mono};text-align:end}
.byk-slide{position:relative;width:1280px;min-height:720px;box-sizing:border-box;display:flex;flex-direction:column;padding:36px 56px 28px;margin:0;border:0;background:linear-gradient(160deg,#0B2233 0%,#04101A 70%);color:#E8F1F7;overflow:hidden}
.byk-slide-top,.byk-slide-foot{display:flex;justify-content:space-between;font-family:${mono};font-size:13px;letter-spacing:0.08em;color:#8FA6B8}
.byk-slide-top{padding-bottom:12px;border-bottom:1px solid rgba(148,163,184,0.35);margin-bottom:22px}
.byk-slide-top span:last-child{color:#129AF1;font-weight:700}
.byk-slide-h{font-family:${exo};font-size:34px;font-weight:800;margin:0 0 18px;color:#FFFFFF}
.byk-slide-b{flex:1;font-size:19px;line-height:1.55}
.byk-slide-foot{padding-top:12px;border-top:1px solid rgba(148,163,184,0.35);margin-top:18px}
.byk-cover{background:radial-gradient(circle at 80% 20%,rgba(18,154,241,0.25),transparent 45%),linear-gradient(160deg,#0B2233 0%,#04101A 70%);min-height:720px}
.byk-cover-t{font-family:${exo};font-size:56px;font-weight:800;line-height:1.15;margin-bottom:18px;color:#FFFFFF}
.byk-cover-s{font-family:${exo};font-size:18px;color:#B8CAD8;line-height:1.6}
.byk-slide .byk-doc{color:#E8F1F7;font-size:19px}
.byk-slide .byk-doc b,.byk-slide .byk-doc strong,.byk-slide .byk-doc h4,.byk-slide .byk-doc h5,.byk-slide .byk-doc th{color:#FFFFFF}
.byk-slide .byk-doc em,.byk-slide .ig-stat span{color:#B8CAD8}
.byk-slide .byk-doc a,.byk-slide .ig-stat b{color:#129AF1}
.byk-slide .byk-doc table{font-size:16px}
.byk-slide .byk-doc th,.byk-slide .byk-doc td,.byk-slide .ig-stat,.byk-slide .ig-steps li,.byk-slide .ig-card{border-color:rgba(148,163,184,0.35)}
.byk-slide .ig-flow>span:not(:last-child)::after{color:#8FA6B8}
.byk-slide .byk-doc code{background:rgba(148,163,184,0.2);color:#E8F1F7}
@media print{
  @page{size:13.333in 7.5in;margin:0}
  body *{visibility:hidden}
  .byk-print,.byk-print *{visibility:visible}
  .byk-print{position:absolute;left:0;top:0;width:13.333in}
  .byk-viewer{max-height:none!important;overflow:visible!important;background:none!important;padding:0!important}
  .byk-frame{width:auto!important;margin:0!important}
  .byk-frame-l{display:none!important}
  .byk-zoom{zoom:1!important;box-shadow:none!important}
  .byk-slide,.byk-pslide{width:13.333in;min-height:7.5in;margin:0!important;border-radius:0!important;break-after:page;page-break-after:always;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .byk-pslide{border:0!important;padding:0!important}
  .byk-pslide input{display:none}
}`

export const DOC_CARD = { background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8 }
