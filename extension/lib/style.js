// Estilos del informe de WE ARE (los mismos para el informe de medición y el de conversión).
// Un solo lugar: si cambia el diseño, cambia en los dos.
export const FONTS = 'https://fonts.googleapis.com/css2?family=Archivo:wght@400;600;800;900&family=Chakra+Petch:wght@500;600&display=swap';

export const REPORT_CSS = `
:root{color-scheme:dark;--bg:#030508;--sunk:#070b12;--raised:#0c121c;--line:#1b2533;--ink:#f2f4f7;--muted:#9aa6b6;--soft:#c9d0da;--orange:#f55726;--ok:#3ddc97;--warn:#ffc24b;--grid:rgba(255,255,255,.035)}
*{box-sizing:border-box;min-width:0}
html,body{background:var(--bg);color:var(--ink);margin:0}
body{font:17px/1.6 Archivo,system-ui,sans-serif;overflow-x:clip;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sky{position:relative;background-image:linear-gradient(var(--grid) 1px,transparent 1px),linear-gradient(90deg,var(--grid) 1px,transparent 1px);background-size:80px 80px}
.sky::before{content:"";position:absolute;inset:0 0 auto 0;height:420px;background:radial-gradient(60% 70% at 50% 0,rgba(245,87,38,.16),transparent 70%);pointer-events:none}
.band{position:relative;padding:clamp(28px,4vw,56px) max(5vw,16px)}
.wrap{max-width:1140px;margin-inline:auto}
.hud,.meta,th,.num,.light,code,.pn{font-family:"Chakra Petch",system-ui,sans-serif}
.hud{color:var(--orange);font-size:13px;letter-spacing:.08em;font-weight:600}
.meta{color:var(--muted);font-size:13px;letter-spacing:.04em;font-weight:500}
header.top{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}
.logo{font:900 22px Archivo,system-ui,sans-serif;letter-spacing:.02em}.logo span{color:var(--orange)}
h1{font-weight:900;font-size:clamp(30px,4.6vw,50px);line-height:1.05;letter-spacing:-.02em;margin:10px 0 14px;text-transform:uppercase;max-width:22ch}
h1 b{color:var(--orange);font-weight:900}
h2{font-weight:800;font-size:clamp(22px,2.6vw,28px);line-height:1.15;margin:6px 0 16px}
h3{font-weight:800;font-size:18px;margin:0 0 6px}
p{margin:0 0 12px;color:var(--soft);max-width:72ch}
.lead{font-size:19px;color:var(--ink);max-width:64ch}
.card{position:relative;background:var(--sunk);border:1px solid var(--line);border-radius:4px;padding:18px 20px}
.card::before,.card::after{content:"";position:absolute;width:12px;height:12px;border-color:var(--orange);border-style:solid}
.card::before{top:-1px;left:-1px;border-width:2px 0 0 2px}.card::after{bottom:-1px;right:-1px;border-width:0 2px 2px 0}
.card.core{border-color:color-mix(in srgb,var(--orange) 60%,var(--line))}
.stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:24px}
.num{font-size:clamp(30px,4vw,42px);font-weight:600;line-height:1}.num.o{color:var(--orange)}
.stats small{display:block;color:var(--muted);font-size:14px;margin-top:8px;line-height:1.4}
.flow{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-top:24px}
.flow .card{padding:14px 16px}
.pn{font-size:32px;font-weight:600;line-height:1;color:transparent;-webkit-text-stroke:1.1px var(--orange)}
.flow h3{font-size:16px;margin:8px 0 4px}.flow p{font-size:14px;margin:0 0 8px}
.flow .alerta{border-color:var(--orange)}.flow .alerta .pn{-webkit-text-stroke:0;color:var(--orange)}
.light{display:inline-flex;align-items:center;gap:8px;font-size:13px;white-space:nowrap}
.light::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor;box-shadow:0 0 8px currentColor}
.l-ok{color:var(--ok)}.l-warn{color:var(--warn)}.l-bad{color:var(--orange)}.l-idle{color:var(--muted)}.l-idle::before{box-shadow:none}
.hall{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.hall h3{font-size:17px;margin:8px 0 0}.hall p{font-size:15px;margin:6px 0 0}
.who{font-family:"Chakra Petch",system-ui,sans-serif;color:var(--muted);font-size:13px;margin-top:10px}
.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px}
ol.steps{list-style:none;padding:0;margin:0;counter-reset:s}
ol.steps li{counter-increment:s;display:grid;grid-template-columns:44px minmax(0,1fr);gap:12px;padding:12px 0;border-top:1px solid var(--line);color:var(--soft)}
ol.steps li::before{content:counter(s,decimal-leading-zero);font-family:"Chakra Petch",system-ui,sans-serif;color:var(--orange);font-weight:600}
ul.sq{list-style:none;padding:0;margin:0}
ul.sq li{position:relative;padding-left:20px;margin:0 0 10px;color:var(--soft)}
ul.sq li::before{content:"";position:absolute;left:0;top:.62em;width:6px;height:6px;background:var(--orange)}
ul.plain{list-style:none;padding:0;margin:0}ul.plain li{padding:8px 0;border-top:1px solid var(--line);color:var(--soft);font-size:15px}
.fsteps{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 6px}
.fstep{flex:1 1 130px;border:1px solid var(--line);border-radius:4px;padding:10px 12px;background:rgba(255,255,255,.02)}
.fstep b{display:block;font-size:14px;margin:6px 0 2px;color:var(--ink)}.fstep small{display:block;color:var(--muted);font-size:12px;line-height:1.35}
.fstep.no{border-color:var(--orange)}
.dev .card{margin-bottom:0}.dev h3{margin:8px 0 6px}.dev ul.plain li{font-size:14px}
.shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px;margin-top:14px}
.shots figure{margin:0}.shots img{width:100%;height:auto;border:1px solid var(--line);border-radius:4px;display:block;background:var(--raised)}
.shots figcaption{font-family:"Chakra Petch",system-ui,sans-serif;color:var(--muted);font-size:12px;margin-top:4px}
.clarity{width:100%;border-collapse:collapse;margin-top:16px;font-size:15px}.clarity th,.clarity td{padding:8px 10px;border-bottom:1px solid var(--line);text-align:right}.clarity th:first-child,.clarity td:first-child{text-align:left}.clarity small{color:var(--muted);font-size:12px}
.forms .card{margin-bottom:12px}.forms h3{font-size:18px;margin:8px 0 2px}.forms .url{color:var(--muted);font-size:13px;word-break:break-all}
pre.code{white-space:pre-wrap;word-break:break-word;background:var(--sunk);border:1px solid var(--line);border-radius:4px;padding:12px;font-size:12.5px;color:var(--soft)}
.annex{border-top:1px solid var(--line)}
.annex h3{margin-top:26px}
.scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:14px}
th{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);text-align:left;font-weight:600;padding:10px 12px;border-bottom:1px solid var(--line)}
td{padding:10px 12px;border-bottom:1px solid var(--line);vertical-align:top;color:var(--soft)}
td:first-child{color:var(--ink);font-weight:600}td.n{font-family:"Chakra Petch",system-ui,sans-serif;color:var(--ink);white-space:nowrap}
code{font-size:13px}
footer{border-top:1px solid var(--line);color:var(--muted);font-size:14px}
footer .wrap{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:center}
@media(max-width:860px){.flow{grid-template-columns:repeat(2,minmax(0,1fr))}.hall,.grid2{grid-template-columns:minmax(0,1fr)}}
@media(max-width:600px){.flow,.stats{grid-template-columns:minmax(0,1fr)}.stack thead{display:none}.stack tr{display:grid;padding-block:8px;border-bottom:1px solid var(--line)}.stack td{border:0;padding:4px 0}.stack td::before{content:attr(data-l);display:block;font-family:"Chakra Petch",system-ui,sans-serif;font-size:12px;color:var(--muted);letter-spacing:.05em;text-transform:uppercase}}
/* Piezas propias del informe de conversión, con el mismo lenguaje visual */
.tablewrap{overflow-x:auto;border:1px solid var(--line);border-radius:4px;margin:10px 0}
.hall .wide{grid-column:1/-1}
.stats.four{grid-template-columns:repeat(4,minmax(0,1fr))}
.chap{display:flex;align-items:center;gap:18px;margin:8px 0 16px}
.chap .pn{font-size:56px}
.chap h2{margin:2px 0 4px}.chap p{margin:0;color:var(--muted);font-size:15px}
.afecta{border-top:1px solid var(--line);margin-top:12px;padding-top:10px}
.afecta b{display:block;font-family:"Chakra Petch",system-ui,sans-serif;color:var(--orange);font-size:12px;letter-spacing:.08em;margin-bottom:4px}
.afecta span{color:var(--soft);font-size:15px}
.src{font-family:"Chakra Petch",system-ui,sans-serif;color:var(--muted);font-size:12px;margin-top:10px;letter-spacing:.03em}
.partida{display:grid;grid-template-columns:auto 1fr;gap:24px;align-items:center}
.partida .num{font-size:clamp(56px,10vw,96px)}
.fun{margin:14px 0}.fun h3{font-size:15px;margin:14px 0 4px}
.fun .r{display:grid;grid-template-columns:minmax(0,11em) minmax(0,1fr) auto;gap:10px;align-items:center;margin:6px 0;font-size:13px}
.fun .b{height:8px;background:var(--raised);border:1px solid var(--line);border-radius:2px}.fun .b i{display:block;height:100%;background:color-mix(in srgb,var(--orange) 80%,transparent)}
.fun .n{font-family:"Chakra Petch",system-ui,sans-serif;text-align:right;white-space:nowrap}
.pasos{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:14px 0}
.paso{border:1px solid var(--line);border-radius:4px;padding:10px 12px;background:rgba(255,255,255,.02)}
.paso .k{font-family:"Chakra Petch",system-ui,sans-serif;color:var(--orange);font-weight:600}.paso b{display:block;font-size:14px;margin:4px 0 2px}.paso span{font-size:12px;color:var(--muted)}
.vis figure{margin:0}.vis .shots{grid-template-columns:repeat(auto-fill,minmax(180px,1fr))}
.vis .shots img{max-height:none}
.pr{display:inline-flex;align-items:center;gap:8px;font-family:"Chakra Petch",system-ui,sans-serif;font-size:12px;white-space:nowrap}
.pr::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
.pr.Alta{color:var(--orange)}.pr.Media{color:var(--warn)}.pr.Baja{color:var(--ok)}
.note{border:1px solid var(--line);border-radius:4px;padding:14px 16px;font-size:14px;color:var(--muted);margin-top:24px;background:rgba(255,255,255,.02)}
.stat-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:12px 0}
.stat-list .v{font-family:"Chakra Petch",system-ui,sans-serif;font-size:24px;font-weight:600;color:var(--orange)}
.stat-list .l{font-weight:600;margin:4px 0}.stat-list small{color:var(--muted);font-size:13px;display:block}
h1 b{color:var(--orange)}
.light.multi{white-space:normal;align-items:flex-start}.light.multi::before{margin-top:.45em;flex:none}
.lead2{font-size:16px;color:var(--soft);max-width:70ch;margin:0 0 18px}
.donde{margin:10px 0;padding:8px 12px;border:1px dashed var(--line);border-radius:4px;font-size:13px;color:var(--soft);word-break:break-word}
.donde b{font-family:"Chakra Petch",system-ui,sans-serif;color:var(--orange);letter-spacing:.08em;font-size:12px;margin-right:8px}
.part{border-top:1px solid var(--line)}.part2{border-top:1px solid var(--line)}
.card ul.plain li code{color:var(--soft);font-size:12px;word-break:break-word}
.flow.c1{grid-template-columns:minmax(0,1fr)}.flow.c2{grid-template-columns:repeat(2,minmax(0,1fr))}.flow.c3{grid-template-columns:repeat(3,minmax(0,1fr))}
@media(max-width:860px){.flow.c3{grid-template-columns:minmax(0,1fr)}}
@media(max-width:600px){.flow.c2{grid-template-columns:minmax(0,1fr)}}
@media(max-width:860px){.stats.four{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:600px){.stats.four{grid-template-columns:minmax(0,1fr)}.partida{grid-template-columns:1fr}.chap .pn{font-size:40px}}
@media print{.band{padding:24px 28px}.card,.hall .card,.flow .card,tr{break-inside:avoid}.annex{break-before:page}}
`;
