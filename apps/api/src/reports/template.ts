import type { InterviewReport, interviewTypes, UiLocale } from '@interview360/contracts';
import en from '@interview360/i18n/en.json' with { type: 'json' };
import hi from '@interview360/i18n/hi.json' with { type: 'json' };
import mr from '@interview360/i18n/mr.json' with { type: 'json' };
import { micromark } from 'micromark';
import { gfm, gfmHtml } from 'micromark-extension-gfm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const catalogue = { en, hi, mr };
export interface ReportDetails { appName: string; name: string; role: string; type: (typeof interviewTypes)[number]; contentLanguage: string; report: InterviewReport }

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
// Raw HTML is escaped and unsafe links are dropped by the converter's defaults.
const markdown = (text: string) => micromark(text, { extensions: [gfm()], htmlExtensions: [gfmHtml()] });

const require = createRequire(import.meta.url);
const face = (family: string, file: string, range: string) =>
  `@font-face{font-family:'${family}';font-weight:100 800;src:url(data:font/woff2;base64,${readFileSync(require.resolve(`@fontsource-variable/${file}`)).toString('base64')}) format('woff2');unicode-range:${range}}`;
let fonts: string | undefined;
const fontCss = () => (fonts ??= [
  face('Latin', 'anek-latin/files/anek-latin-latin-wght-normal.woff2', 'U+0000-00FF,U+2000-206F,U+20AC,U+2122'),
  face('Latin', 'anek-latin/files/anek-latin-latin-ext-wght-normal.woff2', 'U+0100-02FF,U+1E00-1E9F,U+20A0-20AB,U+20AD-20C0'),
  face('Devanagari', 'anek-devanagari/files/anek-devanagari-devanagari-wght-normal.woff2', 'U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20B9,U+25CC,U+A830-A839,U+A8E0-A8FF'),
].join(''));

const css = `
*{box-sizing:border-box;margin:0;padding:0}
body{font:10pt/1.5 Latin,Devanagari,sans-serif;color:#16211c;overflow-wrap:anywhere;-webkit-print-color-adjust:exact}
h1,h2,h3,h4{line-height:1.25;break-after:avoid;font-weight:700}
:is(:lang(hi),:lang(mr)):is(h1,h2,h3,h4){line-height:1.45}
h1{font-size:24pt}h2{font-size:15pt;margin:9mm 0 3mm}h3{font-size:11.5pt}h4{font-size:10pt;font-weight:600;margin-top:3mm}
.app{font-weight:700;color:#1b4d3e;margin-bottom:8mm}
.muted{color:#53625a}.small{font-size:8.5pt}
.sample{border-left:1.2mm solid #f0a51f;background:#e6eee6;padding:3mm 4mm;margin-top:6mm}
.score{display:grid;grid-template-columns:auto 1fr;gap:10mm;margin-top:7mm;align-items:start}
.score b{font-size:44pt;line-height:1}.score .none{font-size:15pt;line-height:1.3;display:block;max-width:40mm}
.note{border-top:.3mm solid #d5ddd4;margin-top:6mm;padding-top:3mm}
ul{padding-left:5mm}li{margin-top:1mm}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10mm}
.row{border-top:.3mm solid #d5ddd4;padding:3mm 0;break-inside:avoid}
.line{display:flex;justify-content:space-between;gap:6mm;align-items:baseline}.line b{font-size:13pt}
.bar{height:1.6mm;background:#d5ddd4;border-radius:1mm;margin:1.5mm 0}.bar i{display:block;height:100%;background:#1b4d3e;border-radius:1mm}
.question{border-top:.5mm solid #1b4d3e;padding:4mm 0 6mm}
.md>*+*{margin-top:2mm}.md :is(h1,h2,h3,h4,h5,h6){font-size:10pt}
.md pre,.md code{font-family:Consolas,'DejaVu Sans Mono',monospace;font-size:8.5pt}.md pre{white-space:pre-wrap;background:#f0f4ef;padding:3mm}
.md table{border-collapse:collapse}.md :is(td,th){border:.3mm solid #d5ddd4;padding:1mm 2mm;text-align:left}
.md img{display:none}
p{orphans:3;widows:3}`;

/** The same report as on screen, as one self-contained page for printing. */
export function reportHtml({ appName, name, role, type, contentLanguage, report }: ReportDetails, locale: UiLocale): string {
  const { report: t, types } = catalogue[locale].interview;
  const date = new Intl.DateTimeFormat(`${locale}-IN`, { dateStyle: 'long', timeZone: 'Asia/Kolkata' }).format(new Date(report.createdAt));
  const lang = `lang="${escape(contentLanguage)}"`;
  const list = (title: string, items: string[], heading = 'h4') => (items.length === 0 ? '' : `<div><${heading}>${escape(title)}</${heading}><ul ${lang}>${items.map((item) => `<li>${escape(item)}</li>`).join('')}</ul></div>`);
  const passage = (title: string, text: string, attribute = lang) => (text ? `<h4>${escape(title)}</h4><div class="md" ${attribute}>${markdown(text)}</div>` : '');

  const competencies = report.competencies.map((item) => `<div class="row"><div class="line"><p><strong>${escape(item.name)}</strong> <span class="muted small">${escape(t.weight.replace('{weight}', String(item.weight)))}</span></p>${item.score === null ? `<span class="muted">${escape(t.notCovered)}</span>` : `<b>${item.score}</b>`}</div>${item.score === null ? '' : `<div class="bar"><i style="width:${item.score}%"></i></div><p class="muted small">${escape(t.confidence[item.confidence])}</p>${item.evidence.length > 0 ? `<p class="muted">${escape(t.evidence)}: ${item.evidence.map((quote) => `“${escape(quote)}”`).join(', ')}</p>` : ''}`}</div>`).join('');
  const questions = report.questions.map((item) => `<section class="question"><div class="line"><h3 ${lang}>${escape(item.question)}</h3>${item.score === null ? `<span class="muted small">${escape(t.unscored)}</span>` : `<b>${item.score}</b>`}</div>
<p class="muted small">${escape([item.competency, t.confidence[item.confidence]].filter(Boolean).join(' · '))}</p>
${passage(t.yourAnswer, item.answer, 'lang=""')}${list(t.correct, item.correctPoints)}${list(t.missing, item.missingPoints)}${list(t.improve, item.improvements)}${passage(t.improved, item.improvedAnswer)}${passage(t.ideal, item.idealApproach)}${list(t.topics, item.learningTopics)}</section>`).join('');

  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:"><title>${escape(`${t.title}: ${role}`)}</title><style>${fontCss()}${css}</style></head><body>
<p class="app">${escape(appName)}</p><h1>${escape(role)}</h1><p class="muted">${escape([name, types[type], date].join(' · '))}</p>
${report.simulated ? `<p class="sample">${escape(t.simulated)}</p>` : ''}
<div class="score"><div><p class="muted small">${escape(t.overall)}</p>${report.overallScore === null ? `<b class="none">${escape(t.unscored)}</b>` : `<b>${report.overallScore}</b> <span class="muted">${escape(t.outOf)}</span>`}</div><div><p ${lang}>${escape(report.summary)}</p><p class="muted small">${escape(t.confidence[report.confidence])}</p></div></div>
<p class="note muted small">${escape(t.disclaimer)}</p>
<div class="two">${list(t.strengths, report.strengths, 'h2')}${list(t.weaknesses, report.weaknesses, 'h2')}</div>
<h2>${escape(t.competencies)}</h2>${competencies}
<h2>${escape(t.questions)}</h2>${questions}
</body></html>`;
}
