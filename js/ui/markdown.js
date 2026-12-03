// ─────────────────────────────────────────────────────────────────────────────
//  UI · markdown.js — a tiny, safe Markdown renderer for the notes reader.
//
//  renderMarkdown(src, { headingBase = 3 }) → HTML string
//
//  Supported: # / ## / ### headings (rendered as h(headingBase + depth), styled by
//  .md-h1/.md-h2/.md-h3), paragraphs, - * + bullet lists, 1. ordered lists,
//  **bold**, *italic* / _italic_, `inline code`, ```fenced code```, > quotes,
//  [links](url).
//
//  Safety: every piece of source text is HTML-escaped BEFORE any markup is added,
//  so the only tags in the output are the ones this file writes. Link targets are
//  allow-listed (http(s), mailto, or scheme-less relative paths); anything else
//  (javascript:, data:, …) renders as plain text.
// ─────────────────────────────────────────────────────────────────────────────

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (t) => t.replace(/[&<>"']/g, (c) => ESC[c]);

// Strip whitespace / control characters (browsers ignore them inside schemes), then allow-list.
function safeHref(escapedUrl) {
  const u = escapedUrl.replace(/[\u0000- \u007f]/g, '');
  if (/^(https?:\/\/|mailto:)/i.test(u)) return u;
  if (u && !u.includes(':')) return u;
  return null;
}

const emphasis = (t) => t
  .replace(/\*\*(?=\S)([^*]+?)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[^*\w])\*(?=\S)([^*]+?)\*(?!\w)/g, '$1<em>$2</em>')
  .replace(/(^|[^\w])_(?=\S)([^_]+?)_(?!\w)/g, '$1<em>$2</em>');

// Inline formatting on ONE escaped run of text. Code spans and links are swapped out
// for placeholders first so emphasis never reaches inside them.
function inline(raw) {
  const slots = [];
  const keep = (htmlPiece) => `\u0001${slots.push(htmlPiece) - 1}\u0001`;
  let t = escape(raw.replace(/\u0001/g, ''));
  t = t.replace(/`([^`]+)`/g, (_, code) => keep(`<code>${code}</code>`));
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, text, url) => {
    const href = safeHref(url);
    if (!href) return text;
    const ext = /^https?:/i.test(href);
    return keep(`<a href="${href}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${emphasis(text)}</a>`);
  });
  t = emphasis(t);
  return t.replace(/\u0001(\d+)\u0001/g, (_, i) => slots[+i]);
}

export function renderMarkdown(src, { headingBase = 3 } = {}) {
  const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let para = [];
  let list = null;   // { tag: 'ul' | 'ol', items: [] }
  let quote = [];

  const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  const flushList = () => {
    if (!list) return;
    out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`);
    list = null;
  };
  const flushQuote = () => {
    if (!quote.length) return;
    out.push(`<blockquote>${renderMarkdown(quote.join('\n'), { headingBase })}</blockquote>`);
    quote = [];
  };
  const flushAll = () => { flushPara(); flushList(); flushQuote(); };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (/^\s*```/.test(line)) {                       // fenced code: copied verbatim (escaped)
      flushAll();
      const lang = (line.match(/^\s*```\s*([\w+-]+)/) || [])[1];
      const buf = [];
      for (i++; i < lines.length && !/^\s*```\s*$/.test(lines[i]); i++) buf.push(lines[i]);
      out.push(`<pre class="md-code"${lang ? ` data-lang="${escape(lang)}"` : ''}><code>${escape(buf.join('\n'))}</code></pre>`);
      continue;
    }
    if (!line.trim()) { flushAll(); continue; }

    const quoted = /^\s*>\s?(.*)$/.exec(line);
    if (quoted) { flushPara(); flushList(); quote.push(quoted[1]); continue; }
    flushQuote();

    const head = /^(#{1,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (head) {
      flushPara(); flushList();
      const depth = head[1].length, level = Math.min(6, headingBase + depth);
      out.push(`<h${level} class="md-h md-h${depth}">${inline(head[2])}</h${level}>`);
      continue;
    }

    const item = /^\s*([-*+]|\d{1,3}[.)])\s+(.*)$/.exec(line);
    if (item) {
      flushPara();
      const tag = /\d/.test(item[1]) ? 'ol' : 'ul';
      if (list && list.tag !== tag) flushList();
      if (!list) list = { tag, items: [] };
      list.items.push(item[2]);
      continue;
    }
    if (list && /^\s{2,}\S/.test(line)) { list.items[list.items.length - 1] += ' ' + line.trim(); continue; }

    flushList();
    para.push(line.trim());
  }
  flushAll();
  return out.join('\n');
}
