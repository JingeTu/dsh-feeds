// Convert @author mentions and parenthetical source lists in a digest summary
// into Markdown links pointing at the original post.
//
// The LLM is asked to emit links, but it often writes plain "（来源：@user）"
// or "（@a、@b）". This module makes those deterministic.

const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function normName(raw) {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[，,。.;；:：、]+$/, '')
    .replace(/等$/, '')
    .trim();
}

function bigrams(s) {
  const t = String(s || '').replace(/[\s\p{P}\p{S}]/gu, '');
  const m = new Map();
  for (let i = 0; i < t.length - 1; i++) {
    const g = t.slice(i, i + 2);
    m.set(g, (m.get(g) || 0) + 1);
  }
  return m;
}

function similarity(a, b) {
  const A = bigrams(a);
  const B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const [g, n] of A) inter += Math.min(n, B.get(g) || 0);
  return inter / Math.sqrt(A.size * B.size);
}

function buildIndex(items) {
  const by = new Map();
  for (const it of items || []) {
    if (!it || !it.url) continue;
    const name = String(it.author || '').trim();
    if (!name) continue;
    if (!by.has(name)) by.set(name, []);
    by.get(name).push(it);
  }
  return by;
}

function resolveName(raw, by) {
  const name = normName(raw);
  if (!name) return null;
  if (by.has(name)) return name;
  const lower = name.toLowerCase();
  for (const key of by.keys()) {
    if (key.toLowerCase() === lower) return key;
  }
  return null;
}

function pickItem(name, line, by) {
  const list = by.get(name) || [];
  let best = list[0];
  let bestScore = -1;
  for (const it of list) {
    const score = similarity(line, it.text || '');
    if (score > bestScore) {
      bestScore = score;
      best = it;
    }
  }
  return best;
}

function linkifyParens(line, by) {
  return line.replace(/([（(])([^）)]*)([）)])/g, (match, open, inner, close) => {
    if (match.includes('](')) return match;
    const prefixMatch = inner.match(/^(\s*来源\s*[:：]\s*)/);
    const prefix = prefixMatch ? prefixMatch[1] : '';
    const rest = inner.slice(prefix.length);
    let changed = false;
    const parts = rest.split(/([、,，;；])/);
    const out = parts.map((part) => {
      if (/^[、,，;；]$/.test(part)) return part;
      const raw = part.trim();
      if (!raw) return part;
      const name = resolveName(raw, by);
      if (!name) return part;
      const it = pickItem(name, line, by);
      if (!it) return part;
      changed = true;
      return part.replace(raw, `[${raw}](${it.url})`);
    }).join('');
    return changed ? open + prefix + out + close : match;
  });
}

function linkifyMentions(line, by) {
  const names = [...by.keys()].sort((a, b) => b.length - a.length);
  return line
    .split(/(\[[^\]]*\]\([^)]*\))/g)
    .map((seg) => {
      if (/^\[[^\]]*\]\([^)]*\)$/.test(seg)) return seg;
      let out = seg;
      for (const name of names) {
        const it = pickItem(name, line, by);
        if (!it) continue;
        const re = new RegExp(`(?<![\\w.+-])@${escRe(name)}(?![A-Za-z0-9_])`, 'g');
        out = out.replace(re, `[@${name}](${it.url})`);
      }
      return out;
    })
    .join('');
}

export function linkifySummary(summary, items) {
  const text = String(summary || '');
  if (!text) return text;
  const by = buildIndex(items);
  if (!by.size) return text;
  return text
    .split('\n')
    .map((line) => {
      if (!line.includes('@') && !/[（(]/.test(line)) return line;
      let out = linkifyParens(line, by);
      out = linkifyMentions(out, by);
      return out;
    })
    .join('\n');
}
