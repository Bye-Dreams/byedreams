// ─────────────────────────────────────────────────────────────────────────────
//  ui-content · sections/markdown.js — the Notes renderer: safe, small, long-form ready.
//
//  renderNote(src) → { html, needsMath }
//    Blocks: # … #### headings (with ids; the note's own top level becomes h2 under the reader's h1, the
//    next h3 … h5), paragraphs, - * + and 1. lists,
//    > quotes, --- rules, | pipe | tables | (GFM, with :--: alignment; v11), ```lang fenced code (light syntax colouring), $$ … $$ and ```math
//    display maths, ```chart JSON charts (rendered to hairline SVG), ![caption](local-image) (an
//    external image is never fetched: it becomes a plain link to it).
//    Inline: **bold**, *italic* / _italic_, `code`, [links](url), $inline maths$.
//    Prose gets typographic quotes and apostrophes (' " → ’ ‘ “ ”); code and maths are untouched.
//  typesetMath(root) → Promise: renders [data-tex] nodes with KaTeX 0.16.11, vendored in
//    assets/vendor/katex/ (MIT; katex.min.js + css + woff2 fonts) and loaded on demand only when
//    a note contains maths. No third-party request.
//
//  Safety: every source run is HTML-escaped before markup is added; link targets are
//  allow-listed (http(s), mailto, relative); images may be relative paths or http(s) URLs (no referrer).
// ─────────────────────────────────────────────────────────────────────────────
import { slugify } from './shared.js';

// Resolved against this module, so the site works from any sub-folder (js/ui/sections/ → assets/).
const KATEX = new URL('../../../assets/vendor/katex/', import.meta.url).href;
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (t) => String(t).replace(/[&<>"']/g, (c) => ESC[c]);

function safeHref(url) {
  const u = String(url).replace(/[\u0000-\u0020\u007f]/g, '');
  if (/^(https?:\/\/|mailto:)/i.test(u)) return u;
  if (u && !/^[a-z][a-z0-9+.-]*:/i.test(u)) return u;
  return null;
}

// Typographic quotes on already-escaped prose (&#39; = ', &quot; = ").
const smart = (t) => t
  .replace(/(\w)&#39;(\w)/g, '$1’$2')                 // don’t, level’s
  .replace(/(^|[\s(\[—–-])&#39;/g, '$1‘')            // opening single quote
  .replace(/&#39;/g, '’')                                // closing single quote / apostrophe
  .replace(/(^|[\s(\[—–-])&quot;/g, '$1“')
  .replace(/&quot;/g, '”');

const emphasis = (t) => t
  .replace(/\*\*(?=\S)([^*]+?)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[^*\w])\*(?=\S)([^*]+?)\*(?!\w)/g, '$1<em>$2</em>')
  .replace(/(^|[^\w])_(?=\S)([^_]+?)_(?!\w)/g, '$1<em>$2</em>');

function inline(raw, state) {
  const slots = [];
  const keep = (piece) => `\u0001${slots.push(piece) - 1}\u0001`;
  let t = String(raw).replace(/\u0001/g, '');
  // maths and code first (their content is never formatted)
  t = t.replace(/\$(?=\S)([^$\n]+?)(?<=\S)\$(?!\d)/g, (_, tex) => { state.needsMath = true; return keep(`<span class="nts-math" data-tex="${escape(tex)}">${escape(tex)}</span>`); });
  t = t.replace(/`([^`]+)`/g, (_, code) => keep(`<code>${escape(code)}</code>`));
  t = escape(t);
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, text, url) => {
    const href = safeHref(url.replace(/&amp;/g, '&'));
    if (!href) return text;
    const ext = /^https?:/i.test(href);
    return keep(`<a class="sx-link" href="${escape(href)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${emphasis(smart(text))}</a>`);
  });
  t = emphasis(smart(t));
  return t.replace(/\u0001(\d+)\u0001/g, (_, i) => slots[+i]);
}

// ---------------------------------------------------------------- code colouring (tiny, language-agnostic)
const KW = /\b(if|else|for|while|return|const|let|var|function|class|struct|def|import|from|export|new|delete|auto|int|void|bool|true|false|null|None|True|False|in|of|and|or|not|public|private|template|typename|using|namespace|async|await|yield|break|continue|switch|case|default|try|catch|throw|lambda|self|this)\b/g;
function highlight(code) {
  const out = [];
  const re = /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b\d+(?:\.\d+)?\b)/g;
  let last = 0, m;
  while ((m = re.exec(code))) {
    out.push(escape(code.slice(last, m.index)).replace(KW, '<span class="tk-k">$1</span>'));
    const cls = m[1] ? 'tk-c' : m[2] ? 'tk-s' : 'tk-n';
    out.push(`<span class="${cls}">${escape(m[0])}</span>`);
    last = m.index + m[0].length;
  }
  out.push(escape(code.slice(last)).replace(KW, '<span class="tk-k">$1</span>'));
  return out.join('');
}

// ---------------------------------------------------------------- charts (```chart JSON)
// { "type": "line" | "bar", "x": [labels], "series": [{ "name", "y": [numbers] }], "caption", "yLabel" }
function chart(json) {
  let spec;
  try { spec = JSON.parse(json); } catch { return `<pre class="nts-code"><code>${escape(json)}</code></pre>`; }
  const W = 640, H = 270, L = 48, R = 16, T = 34, B = 34;
  const xs = spec.x || [];
  const series = (spec.series || []).filter((s) => Array.isArray(s.y));
  const all = series.flatMap((s) => s.y).filter(Number.isFinite);
  if (!xs.length || !all.length) return '';
  let lo = Math.min(0, ...all), hi = Math.max(...all);
  if (hi === lo) hi = lo + 1;
  const X = (i) => L + (xs.length === 1 ? 0.5 : i / (xs.length - 1)) * (W - L - R);
  const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  let g = '';
  for (let k = 0; k <= 4; k++) {
    const v = lo + (k / 4) * (hi - lo), y = Y(v);
    g += `<line x1="${L}" y1="${y}" x2="${W - R}" y2="${y}" class="dg-t"/><text x="${L - 8}" y="${y + 4}" class="dg-s" text-anchor="end">${escape(+v.toFixed(2))}</text>`;
  }
  xs.forEach((x, i) => { g += `<text x="${X(i)}" y="${H - 12}" class="dg-s" text-anchor="middle">${escape(x)}</text>`; });
  series.forEach((s, si) => {
    const cls = si === 0 ? 'dg-l dg-a' : 'dg-l';
    if (spec.type === 'bar') {
      const bw = Math.max(4, ((W - L - R) / xs.length) * 0.6 / series.length);
      s.y.forEach((v, i) => { const x = X(i) - (bw * series.length) / 2 + si * bw; g += `<rect x="${x}" y="${Y(Math.max(v, 0))}" width="${bw - 2}" height="${Math.abs(Y(v) - Y(0))}" class="${cls} dg-fa"/>`; });
    } else {
      g += `<path d="${s.y.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('')}" class="${cls}"/>`;
    }
    if (s.name) {   // legend above the plot, left to right, a short swatch per series
      const lx = L + si * 150;
      g += `<line x1="${lx}" y1="${T - 10}" x2="${lx + 16}" y2="${T - 10}" class="${cls}"/><text x="${lx + 22}" y="${T - 6}" class="dg-s">${escape(s.name)}</text>`;
    }
  });
  if (spec.yLabel) g += `<text x="${L - 8}" y="${T - 22}" class="dg-s" text-anchor="end">${escape(spec.yLabel)}</text>`;
  const svg = `<svg class="dg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escape(spec.caption || 'Chart')}">${g}</svg>`;
  return `<figure class="nts-fig">${svg}${spec.caption ? `<figcaption>${inline(spec.caption, {})}</figcaption>` : ''}</figure>`;
}

// ---------------------------------------------------------------- blocks
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
/** '| a | b |' → ['a', 'b'] (escaped pipes \| stay in the cell) */
const cells = (row) => String(row).trim().replace(/^\|/, '').replace(/(?<!\\)\|\s*$/, '')
  .split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
export function renderNote(src) {
  const state = { needsMath: false };
  const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let para = [], list = null, quote = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '), state)}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i, state)}</li>`).join('')}</${list.tag}>`); list = null; } };
  const flushQuote = () => { if (quote.length) { out.push(`<blockquote><p>${inline(quote.join(' '), state)}</p></blockquote>`); quote = []; } };
  const flush = () => { flushPara(); flushList(); flushQuote(); };
  // the note's top heading level (outside code fences) → h2, so the hierarchy has no gap under the h1
  let top = 4, inFence = false;
  for (const l of lines) {
    if (/^```/.test(l)) inFence = !inFence;
    const m = !inFence && /^(#{1,4})\s+\S/.exec(l);
    if (m) top = Math.min(top, m[1].length);
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^```\s*([\w-]*)\s*$/.exec(line);
    if (fence) {
      flush();
      const lang = fence[1].toLowerCase();
      const buf = [];
      while (++i < lines.length && !/^```\s*$/.test(lines[i])) buf.push(lines[i]);
      const body = buf.join('\n');
      if (lang === 'math' || lang === 'tex' || lang === 'latex') { state.needsMath = true; out.push(`<div class="nts-math nts-math--block" data-tex="${escape(body)}" data-display="1">${escape(body)}</div>`); }
      else if (lang === 'chart') out.push(chart(body));
      else out.push(`<pre class="nts-code"${lang ? ` data-lang="${escape(lang)}"` : ''}><code>${highlight(body)}</code></pre>`);
      continue;
    }
    if (/^\$\$/.test(line.trim())) {
      flush();
      const buf = [line.trim().replace(/^\$\$/, '')];
      if (!/\$\$$/.test(buf[0]) || buf[0] === '') { while (++i < lines.length && !/\$\$\s*$/.test(lines[i])) buf.push(lines[i]); if (i < lines.length) buf.push(lines[i].replace(/\$\$\s*$/, '')); }
      else buf[0] = buf[0].replace(/\$\$$/, '');
      state.needsMath = true;
      const tex = buf.join('\n').trim();
      out.push(`<div class="nts-math nts-math--block" data-tex="${escape(tex)}" data-display="1">${escape(tex)}</div>`);
      continue;
    }
    // a pipe table: a header row, a |---|:---:| rule, then rows (GFM); wrapped so it scrolls on its own
    if (/\|/.test(line) && i + 1 < lines.length && TABLE_RULE.test(lines[i + 1]) && /\|/.test(lines[i + 1])) {
      flush();
      const head = cells(line);
      const align = cells(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /^-+:$/.test(c) ? 'right' : /^:-+$/.test(c) ? 'left' : ''));
      const rows = [];
      i += 1;
      while (i + 1 < lines.length && /\|/.test(lines[i + 1]) && lines[i + 1].trim()) rows.push(cells(lines[++i]));
      const td = (tag, c, k) => `<${tag}${align[k] ? ` style="text-align:${align[k]}"` : ''}>${inline(c, state)}</${tag}>`;
      out.push(`<div class="nts-table" tabindex="0"><table><thead><tr>${head.map((c, k) => td('th', c, k)).join('')}</tr></thead>`
        + `<tbody>${rows.map((r) => `<tr>${head.map((_, k) => td('td', r[k] || '', k)).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    const hd = /^(#{1,4})\s+(.*)$/.exec(line);
    if (hd) {
      flush();
      const level = Math.min(5, Math.max(2, hd[1].length - top + 2));
      out.push(`<h${level} id="n-${slugify(hd[2])}">${inline(hd[2], state)}</h${level}>`);
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { flush(); out.push('<hr>'); continue; }
    const img = /^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/.exec(line);
    if (img) {
      flush();
      const href = safeHref(img[2]);
      // local and external (http/https) images alike; an external one is fetched without a referrer
      const ext = href && /^https?:/i.test(href);
      if (href && !/^mailto:/i.test(href)) out.push(`<figure class="nts-fig"><img src="${escape(href)}" alt="${escape(img[1])}" loading="lazy" decoding="async"${ext ? ' referrerpolicy="no-referrer"' : ''}>${img[1] ? `<figcaption>${inline(img[1], state)}</figcaption>` : ''}</figure>`);
      continue;
    }
    const q = /^>\s?(.*)$/.exec(line);
    if (q) { flushPara(); flushList(); quote.push(q[1]); continue; }
    const li = /^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (li) {
      flushPara(); flushQuote();
      const tag = /\d/.test(li[1]) ? 'ol' : 'ul';
      if (!list || list.tag !== tag) { flushList(); list = { tag, items: [] }; }
      list.items.push(li[2]);
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    if (list && /^\s{2,}\S/.test(line)) { list.items[list.items.length - 1] += ' ' + line.trim(); continue; }
    flushList(); flushQuote();
    para.push(line.trim());
  }
  flush();
  return { html: out.join('\n'), needsMath: state.needsMath };
}

// ---------------------------------------------------------------- KaTeX on demand (vendored)
let katexP = null;
function loadKatex() {
  if (!katexP) {
    if (!document.querySelector('link[data-katex]')) {
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = `${KATEX}katex.min.css`; l.dataset.katex = '1';
      document.head.append(l);
    }
    katexP = window.katex ? Promise.resolve(window.katex) : new Promise((resolve, reject) => {
      const sc = document.createElement('script');      // the UMD build defines window.katex
      sc.src = `${KATEX}katex.min.js`;
      sc.async = true;
      sc.onload = () => (window.katex ? resolve(window.katex) : reject(new Error('katex missing')));
      sc.onerror = () => { sc.remove(); reject(new Error('katex failed to load')); };
      document.head.append(sc);
    }).catch((err) => { katexP = null; throw err; });
  }
  return katexP;
}
export async function typesetMath(root) {
  const nodes = root.querySelectorAll('[data-tex]');
  if (!nodes.length) return;
  try {
    const katex = await loadKatex();
    nodes.forEach((n) => {
      try { katex.render(n.dataset.tex, n, { displayMode: n.dataset.display === '1', throwOnError: false, output: 'htmlAndMathml' }); } catch { /* leave the source visible */ }
    });
  } catch (err) {
    console.warn('[sections] KaTeX unavailable — showing TeX source', err);
  }
}
