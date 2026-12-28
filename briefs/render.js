// Small Markdown renderer. All report text is escaped first: it includes words taken from web pages.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const inline = s => esc(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');

const cells = l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
const isTable = (L, i) => /^\s*\|/.test(L[i] || '') && /^\s*\|[\s:|-]+$/.test(L[i + 1] || '');
const sign = c => /^\+\s?[\d.]*[1-9]/.test(c) ? ' class="up"' : /^[−–-]\s?[\d.]*[1-9]/.test(c) ? ' class="dn"' : '';

export function readTable(md) {
  const L = md.split('\n');
  for (let i = 0; i < L.length; i++) if (isTable(L, i)) {
    let j = i + 2; const rows = [];
    while (/^\s*\|/.test(L[j] || '')) rows.push(cells(L[j++]));
    return { head: cells(L[i]), rows, rest: [...L.slice(0, i), ...L.slice(j)].join('\n') };
  }
  return null;
}

export function md(src) {
  const L = src.replace(/\r/g, '').split('\n'), out = [];
  for (let i = 0; i < L.length;) {
    const l = L[i];
    if (!l.trim()) { i++; continue; }
    if (/^\s*```/.test(l)) {
      const b = []; i++;
      while (i < L.length && !/^\s*```/.test(L[i])) b.push(L[i++]);
      i++;
      out.push(`<div class="copy"><pre>${esc(b.join('\n'))}</pre><button type="button" data-copy>Copy</button></div>`);
      continue;
    }
    if (isTable(L, i)) {
      const h = cells(L[i]); i += 2; let r = '';
      while (/^\s*\|/.test(L[i] || '')) r += '<tr>' + cells(L[i++]).map(c => `<td${sign(c)}>${inline(c)}</td>`).join('') + '</tr>';
      out.push(`<div class="scroll${h.length > 5 ? ' wide' : ''}"><table><thead><tr>${h.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${r}</tbody></table></div>`);
      continue;
    }
    const hd = l.match(/^(#{1,6})\s+(.*)/);
    if (hd) { out.push(`<h3>${inline(hd[2])}</h3>`); i++; continue; }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      const tag = /^\s*\d/.test(l) ? 'ol' : 'ul'; let r = '';
      while (i < L.length && (/^\s*([-*•]|\d+[.)])\s+/.test(L[i]) || (/^\s{2,}\S/.test(L[i])))) {
        const m = L[i].match(/^(\s*)([-*•]|\d+[.)])\s+(.*)/);
        r += m ? `<li${m[1].length > 1 ? ' class="sub"' : ''}>${inline(m[3])}</li>` : '';
        i++;
      }
      out.push(`<${tag}>${r}</${tag}>`);
      continue;
    }
    const p = [];
    while (i < L.length && L[i].trim() && !/^(#{1,6}\s|\s*```|\s*[-*•]\s)/.test(L[i]) && !isTable(L, i)) p.push(inline(L[i++].replace(/^>\s?/, '')));
    if (!p.length) p.push(inline(L[i++]));
    out.push(`<p>${p.join('<br>')}</p>`);
  }
  return out.join('');
}

// Splits "## Heading" sections. The "# Title" line is dropped because the app shows the title itself.
export function sections(src) {
  const out = [{ title: '', body: '' }]; let fence = false;
  for (const l of src.replace(/\r/g, '').split('\n')) {
    if (/^\s*```/.test(l)) fence = !fence;
    const m = !fence && l.match(/^##\s+(.*)/);
    if (m) out.push({ title: m[1].trim(), body: '' });
    else if (fence || !/^#\s/.test(l)) out[out.length - 1].body += l + '\n';
  }
  return out.filter(s => s.title || s.body.trim());
}

const num = s => { const m = String(s ?? '').match(/([+−–-]?)\s*(\d+)/); return m ? (/[−–-]/.test(m[1]) ? -1 : 1) * +m[2] : null; };

// Bias comes from the "## Bias" table, or from a line such as "**Bias:** ES Long Mild (+3, was +1) · NQ Neutral (0)".
export function bias(src) {
  const s = sections(src).find(x => /^bias$/i.test(x.title)), t = s && readTable(s.body);
  if (t && /contract/i.test(t.head[0])) {
    const si = t.head.findIndex(h => /score/i.test(h));
    return t.rows.map(r => ({ name: r[0].split('/')[0].trim(), dir: r[1], conv: /^[—–-]?$/.test(r[2] || '') ? '' : r[2], score: si > 0 ? num(r[si]) : null }));
  }
  const line = src.split('\n').find(l => /bias:?\**:?/i.test(l) && /\bES\b/.test(l));
  if (!line) return null;
  const out = [];
  for (const m of line.matchAll(/\b(ES|NQ)\b[^·]*?(Long|Short|Neutral)\s*(Really hot|Hot|Mild)?\s*(?:\(([^)·]*))?/gi)) {
    const [now, was] = (m[4] || '').split(',');
    out.push({ name: m[1].toUpperCase(), dir: m[2], conv: m[3] || '', score: num(now), was: num(was) });
  }
  return out.length ? out : null;
}
export const trigger = src => (src.match(/\*\*Trigger:?\*\*:?\s*(.+)/i) || [])[1] || '';
