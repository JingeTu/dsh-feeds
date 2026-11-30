import { mkdir, readFile, writeFile, readdir, stat, unlink, open } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { linkifySummary } from './linkify.js';

const API = '/dsh-feeds/api';

function dataDir() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  return path.join(home, 'integrations', 'dsh-feeds');
}
function configPath() { return path.join(dataDir(), 'config.json'); }
function digestDir() { return path.join(dataDir(), 'digests'); }

const DEFAULT_CONFIG = {
  weibo: { cookies: '', accounts: [], keywords: [] },
  x: { cookies: '', accounts: [], keywords: [], python: '', proxy: '' },
  llm: { provider: '', model: '' },
  schedule: { times: ['12:00', '18:00'] },
  maxItems: 10,
  // 单个账号最多贡献几条，防止大号刷屏（实测不设限时华为一家占了 7/40）
  maxPerAuthor: 1,
  // 屏蔽的账号：直接不进简报。默认拦掉已知的股市喊单号——实测 wu2198 两条
  // 无信息量的喊单占掉了入选内容 70% 的点赞权重，会把真正的产业新闻挤出去。
  // 只按「账号」屏蔽，不按文本关键词过滤：试过 /净流入|涨停|估值/ 这类正则，
  // 会把「AI 再破黎曼猜想」「三星人形机器人」这类正常新闻一起误杀。
  blockedAuthors: ['wu2198', '南山玩转债', '玉麒麟闯大A', '财师爷', '江衍霖'],
  retentionDays: 7,
};

async function loadConfig() {
  try {
    const raw = JSON.parse(await readFile(configPath(), 'utf8'));
    return { ...DEFAULT_CONFIG, ...raw,
      weibo: { ...DEFAULT_CONFIG.weibo, ...(raw.weibo || {}) },
      x: { ...DEFAULT_CONFIG.x, ...(raw.x || {}) },
      llm: { ...DEFAULT_CONFIG.llm, ...(raw.llm || {}) },
      schedule: { ...DEFAULT_CONFIG.schedule, ...(raw.schedule || {}) } };
  } catch { return structuredClone(DEFAULT_CONFIG); }
}
async function saveConfig(cfg) {
  await mkdir(dataDir(), { recursive: true, mode: 0o700 });
  await writeFile(configPath(), JSON.stringify(cfg, null, 2), { mode: 0o600 });
}
function publicConfig(cfg) {
  return {
    ...cfg,
    weibo: { ...cfg.weibo, cookies: cfg.weibo.cookies ? '已配置' : '' },
    x: { ...cfg.x, cookies: cfg.x.cookies ? '已配置' : '' },
  };
}
function mergeSecrets(incoming, current) {
  const next = structuredClone(current);
  for (const key of ['weibo', 'x']) {
    const c = incoming?.[key];
    if (!c) continue;
    if (Object.hasOwn(c, 'cookies')) next[key].cookies = c.cookies === '已配置' ? current[key].cookies : (c.cookies || '');
    if (Array.isArray(c.accounts)) next[key].accounts = c.accounts;
    if (Array.isArray(c.keywords)) next[key].keywords = c.keywords;
    if (typeof c.python === "string") next[key].python = c.python;
    if (typeof c.proxy === "string") next[key].proxy = c.proxy;
  }
  if (incoming?.llm) next.llm = { ...next.llm, ...incoming.llm };
  if (incoming?.schedule?.times) next.schedule.times = incoming.schedule.times;
  if (incoming?.maxItems) next.maxItems = Number(incoming.maxItems);
  if (incoming?.maxPerAuthor) next.maxPerAuthor = Number(incoming.maxPerAuthor);
  if (Array.isArray(incoming?.blockedAuthors)) next.blockedAuthors = incoming.blockedAuthors.map(x => String(x).trim()).filter(Boolean);
  if (incoming?.retentionDays !== undefined) next.retentionDays = Number(incoming.retentionDays);
  return next;
}

function cleanText(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseWeiboTime(raw, now = new Date()) {
  const s = String(raw || '').trim();
  let m;
  if ((m = s.match(/^(\d+)\s*分钟前/))) return new Date(now.getTime() - Number(m[1]) * 60000);
  if ((m = s.match(/^(\d+)\s*小时前/))) return new Date(now.getTime() - Number(m[1]) * 3600000);
  if ((m = s.match(/^今天\s*(\d{1,2}):(\d{2})/))) {
    const d = new Date(now); d.setHours(Number(m[1]), Number(m[2]), 0, 0); return d;
  }
  if ((m = s.match(/^昨天\s*(\d{1,2}):(\d{2})/))) {
    const d = new Date(now); d.setDate(d.getDate() - 1); d.setHours(Number(m[1]), Number(m[2]), 0, 0); return d;
  }
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})/))) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  }
  if ((m = s.match(/^([A-Za-z]{3}) ([A-Za-z]{3}) (\d{1,2}) (\d{2}):(\d{2}):(\d{2}) \+0800 (\d{4})/))) {
    const months = { Jan:0,Feb:1,Mar:2,Apr:3,May:4,Jun:5,Jul:6,Aug:7,Sep:8,Oct:9,Nov:10,Dec:11 };
    if (months[m[2]] !== undefined) return new Date(Number(m[7]), months[m[2]], Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
  }
  return null;
}

async function weiboGet(params, cookies) {
  const url = 'https://m.weibo.cn/api/container/getIndex?' + new URLSearchParams(params).toString();
  const res = await fetch(url, {
    headers: {
      cookie: cookies,
      'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      accept: 'application/json',
    },
  });
  if (!res.ok) throw new Error('weibo HTTP ' + res.status);
  return res.json();
}

// 时间窗口：只收最近 12 小时。原来 26 小时会把跨夜的旧内容一起堆进来，
// 配合每天 5 个时间点（8/12/16/21/23），12 小时足以覆盖且不会重叠堆积。
const WEIBO_WINDOW_MS = 12 * 3600000;

function weiboPosts(cards, now) {
  const out = [];
  const visit = (card) => {
    const mb = card?.mblog;
    if (mb) {
      const text = cleanText(mb.text);
      const dt = parseWeiboTime(mb.created_at, now);
      if (text.length >= 15 && dt && now - dt <= WEIBO_WINDOW_MS) {
        out.push({
          id: String(mb.id),
          author: mb.user?.screen_name || '',
          text,
          url: 'https://m.weibo.cn/detail/' + mb.id,
          time: dt.toISOString(),
          likes: Number(mb.attitudes_count || 0),
          comments: Number(mb.comments_count || 0),
          reposts: Number(mb.reposts_count || 0),
        });
      }
    }
    for (const child of card?.card_group || []) visit(child);
  };
  for (const card of cards || []) visit(card);
  return out;
}

// 按互动量挑选要进简报的内容。
//
// 几个刻意的设计：
// 1. 用 log 压缩互动量再排序。原始点赞数极度倾斜（实测中位数 7、最高 6244），
//    直接比大小等于让少数几条爆款垄断全部名额。
// 2. 转发/评论权重高于点赞。点赞常是顺手点的，转发评论更接近「值得看」。
//    X 侧只有 likeCount，缺的字段按 0 处理，不影响排序逻辑。
// 3. 每账号名额上限：不设的话单个大号能占掉一大半（实测华为一家占 7/40）。
//    名额满了的条目不是丢掉，而是留作候选——首位名额没选满时回头补。
// 4. 时间做微弱加权，让同等互动下新的优先，但不足以压过互动差异。
//
// 关于内容质量的说明（重要）：
// 试过用「信息密度」启发式（数字/型号/长度）给文本降权，实测无效——
// 炒股喊单「龙头从404.03到835.6涨了一倍多」数字密度极高反而拿满分。
// 文本启发式容易误伤，已放弃。真正的干扰源是特定领域账号（股市黑嘴），
// 按账号屏蔽（cfg.blockedAuthors）才是可靠做法，也便于用户自己调整。
function engagementScore(p, newestMs) {
  const likes = Math.log1p(Number(p.likes || 0));
  const comments = Math.log1p(Number(p.comments || 0));
  const reposts = Math.log1p(Number(p.reposts || 0));
  const base = likes + 1.2 * comments + 1.5 * reposts;
  // 越新越高，最多加 0.35（约相当于 log 空间里的微弱优势）
  const ageHours = newestMs > 0 && p.time ? Math.max(0, (newestMs - Date.parse(p.time)) / 3600000) : 0;
  const recency = 0.35 * Math.exp(-ageHours / 6);
  return base + recency;
}

/** 账号是否在屏蔽名单里（忽略大小写与首尾 @）。 */
function isBlocked(author, blocked) {
  if (!blocked || !blocked.length) return false;
  const a = String(author || '').replace(/^@/, '').trim().toLowerCase();
  return blocked.some(b => String(b || '').replace(/^@/, '').trim().toLowerCase() === a);
}

// 盘面术语：谈论股价/行情，而不是产品与技术。
//
// 为什么只认这类词：试过更宽的「必须含具体实体」过滤（日期/量级/型号/技术词），
// 实测误伤 34% 的正常内容——「FSD v15」「理想马赫VLA」这类真新闻被滤掉，
// 而「沪指上涨48.82点」这种喊单因为含数字反而躲过。词表窄一点才准。
//
// 实测：全量 146 条里只命中 5 条，命中者全是炒股号，正常新闻零误伤。
// 未命中的漏网者（如「表现得真出色」）会因互动分低自然排在后面，不必强求。
const MARKET_JARGON = /沪指|创业板|深成指|涨停|跌停|上涨\d|下跌\d|净流入|成交额|盘中|收盘|涨幅榜|领涨|板块儿|放量|缩量|个股|大盘|盘面|\d+\s*厘?米/i;

/** 是否为盘面喊单（命中盘面术语即视为噪声）。 */
function isMarketChatter(text) {
  return MARKET_JARGON.test(String(text || ''));
}

/**
 * 按互动量加权、带每账号名额上限地选出 limit 条，结果按时间倒序返回（简报仍按时间读）。
 * @param {object[]} posts 已去重的帖子（含 likes/comments/reposts/time）
 * @param {number} limit 最多多少条
 * @param {number} maxPerAuthor 每账号最多几条
 */
function rankByEngagement(posts, limit, maxPerAuthor, blockedAuthors) {
  if (!Array.isArray(posts) || posts.length === 0) return [];
  const usable = posts.filter(p =>
    !isBlocked(p.author, blockedAuthors) && !isMarketChatter(p.text));
  if (usable.length === 0) return [];
  const newestMs = usable.reduce((m, p) => Math.max(m, Date.parse(p.time) || 0), 0);
  const scored = usable
    .map(p => ({ p, score: engagementScore(p, newestMs) }))
    .sort((a, b) => b.score - a.score);

  const picked = [];
  const perAuthor = new Map();
  const overflow = [];
  const cap = Math.max(1, Number(maxPerAuthor) || 1);

  for (const entry of scored) {
    if (picked.length >= limit) break;
    const author = entry.p.author || '';
    const used = perAuthor.get(author) || 0;
    if (used >= cap) { overflow.push(entry); continue; }
    perAuthor.set(author, used + 1);
    picked.push(entry.p);
  }

  // 账号太集中导致没选满时，用超额的最高分补上，避免简报比预期短
  for (const entry of overflow) {
    if (picked.length >= limit) break;
    picked.push(entry.p);
  }

  picked.sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')));
  return picked;
}

// 微博抓取：逐个账号/关键词请求，失败必须冒泡到 /run，否则界面只显示 “0 条” 看不出原因。
async function collectWeibo(cfg) {
  if (!cfg.weibo.cookies) throw new Error('请先在设置里填写微博 cookie');
  const accounts = (cfg.weibo.accounts || []).map(s => String(s).trim()).filter(Boolean);
  const keywords = (cfg.weibo.keywords || []).map(s => String(s).trim()).filter(Boolean);
  if (!accounts.length && !keywords.length) throw new Error('微博没有配置任何账号或关键词，请先在「设置 / 预设账号」里选择');
  const now = new Date();
  const posts = [];
  const errors = [];
  for (const uid of accounts) {
    try {
      const data = await weiboGet({ type: 'uid', value: uid, containerid: '107603' + uid }, cfg.weibo.cookies);
      posts.push(...weiboPosts(data?.data?.cards, now));
    } catch (e) { errors.push('账号 ' + uid + '：' + String(e?.message || e)); }
    await new Promise(r => setTimeout(r, 1500));
  }
  for (const kw of keywords) {
    try {
      // 搜索只取第一页：带 page 参数翻页时 m.weibo.cn 返回 ok:0，可以直接省略。
      const data = await weiboGet({ containerid: '100103type=1&q=' + kw, page_type: 'searchall' }, cfg.weibo.cookies);
      posts.push(...weiboPosts(data?.data?.cards, now));
    } catch (e) { errors.push('关键词「' + kw + '」：' + String(e?.message || e)); }
    await new Promise(r => setTimeout(r, 1500));
  }
  const seen = new Set();
  const uniq = posts.filter(p => !seen.has(p.id) && seen.add(p.id));
  uniq.sort((a, b) => b.time.localeCompare(a.time));
  if (!posts.length && errors.length) {
    throw new Error('微博抓取全部失败：' + errors.slice(0, 4).join('；') + (errors.length > 4 ? ' 等 ' + errors.length + ' 个请求' : ''));
  }
  if (errors.length) console.error('[dsh-feeds] weibo partial failures', errors.slice(0, 6));
  return rankByEngagement(uniq, cfg.maxItems || 10, cfg.maxPerAuthor ?? 1, cfg.blockedAuthors);
}

async function ensureXPython(cfg) {
  if (cfg.x.python) return cfg.x.python;
  const venvDir = path.join(dataDir(), 'venv');
  const venvPy = path.join(venvDir, 'bin', 'python');
  if (existsSync(venvPy)) {
    try { execFileSync(venvPy, ['-c', 'import twscrape'], { stdio: 'ignore' }); return venvPy; } catch {}
  }
  if (!existsSync(venvPy)) {
    execFileSync('python3', ['-m', 'venv', venvDir], { timeout: 120000 });
  }
  execFileSync(venvPy, ['-m', 'pip', 'install', '-q', 'twscrape'], { timeout: 600000 });
  return venvPy;
}

async function collectX(cfg) {
  if (!cfg.x.cookies) throw new Error('请先在设置里填写 X cookie');
  const script = fileURLToPath(new URL('./collectors/x.py', import.meta.url));
  const python = cfg.x.python || await ensureXPython(cfg);
  const payload = JSON.stringify({
    cookies: cfg.x.cookies,
    db: path.join(dataDir(), 'twscrape.db'),
    accounts: cfg.x.accounts,
    keywords: cfg.x.keywords,
    limit: 20,
    proxy: cfg.x.proxy || '',
  });
  const raw = await new Promise((resolve, reject) => {
    const child = spawn(python, [script], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('error', e => reject(new Error('无法启动 Python：' + e.message)));
    child.on('close', code => {
      if (code !== 0) return reject(new Error(err.trim() || ('x.py exited ' + code)));
      try { resolve(JSON.parse(out)); }
      catch { reject(new Error('x.py 输出无法解析：' + out.slice(0, 200))); }
    });
    child.stdin.end(payload);
  });
  // 与微博同一套挑选规则（互动量加权 + 每账号名额）
  return rankByEngagement(raw, cfg.maxItems || 10, cfg.maxPerAuthor ?? 1, cfg.blockedAuthors);
}

async function summarize(ctx, cfg, source, items) {
  const provider = cfg.llm.provider, model = cfg.llm.model;
  if (!provider || !model || !items.length) return '';
  const label = source === 'x' ? 'X' : '微博';
  const body = items.map((p, i) => (i + 1) + '. @' + p.author + ' ' + p.text.slice(0, 240) + ' ' + p.url).join("\n");
  const prompt = "以下是最近抓取的" + label + "条目。请去重合并同一事件，输出四段：## 技术、## 产品、## 产业、## 海外。每条以 “- **短标题**：摘要（来源）” 格式，保留公司、数字、时间；来源必须写成 Markdown 链接 [@用户名](原文URL)，URL 只能使用输入条目中给出的 url，不要只写 @用户名，不要编造链接。\n\n" + body;
  const messages = [
    { role: 'system', content: [{ type: 'text', text: '你是中文信息编辑。只输出 Markdown，不要解释。' }] },
    { role: 'user', content: [{ type: 'text', text: prompt }] },
  ];
  let text = '';
  for await (const chunk of ctx.llm.stream({ provider, model, messages, maxTokens: 3500, sessionId: 'dsh-feeds' })) {
    if (chunk?.type === 'finish' && chunk.reason?.kind === 'error') console.error('[dsh-feeds] llm failed', JSON.stringify(chunk.reason));
    if (typeof chunk?.text === 'string' && (chunk.type === 'text-delta' || chunk.type === 'text')) text += chunk.text;
    else if (typeof chunk?.delta === 'string' && chunk.type === 'text-delta') text += chunk.delta;
  }
  return linkifySummary(text.trim(), items);
}

async function pruneDigests(source, days) {
  const keep = Number(days);
  if (!keep || keep <= 0) return;
  const cutoff = Date.now() - keep * 86400000;
  try {
    const files = await readdir(digestDir());
    for (const f of files) {
      if (!f.startsWith(source + '-') || !f.endsWith('.json')) continue;
      const fp = path.join(digestDir(), f);
      try {
        const doc = JSON.parse(await readFile(fp, 'utf8'));
        if (Date.parse(doc.created_at) < cutoff) await unlink(fp);
      } catch {}
    }
  } catch {}
}

async function saveDigest(source, items, summary = '') {
  await mkdir(digestDir(), { recursive: true, mode: 0o700 });
  const now = new Date();
  const local = new Date(now.getTime() + 8 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = local.getUTCFullYear() + pad(local.getUTCMonth() + 1) + pad(local.getUTCDate()) + '-' + pad(local.getUTCHours()) + pad(local.getUTCMinutes()) + pad(local.getUTCSeconds());
  const id = source + '-' + stamp;
  const doc = {
    id, source,
    title: (source === 'weibo' ? '微博简报' : 'X 简报') + ' · ' + pad(local.getUTCMonth() + 1) + '-' + pad(local.getUTCDate()) + ' ' + pad(local.getUTCHours()) + ':' + pad(local.getUTCMinutes()),
    created_at: now.toISOString(),
    count: items.length,
    summary,
    items,
  };
  await writeFile(path.join(digestDir(), id + '.json'), JSON.stringify(doc, null, 2), { mode: 0o600 });
  return { id, title: doc.title, created_at: doc.created_at, count: items.length };
}

async function listDigests(source) {
  try {
    const files = await readdir(digestDir());
    const out = [];
    for (const f of files) {
      if (!f.endsWith('.json') || !f.startsWith(source + '-')) continue;
      const doc = JSON.parse(await readFile(path.join(digestDir(), f), 'utf8'));
      out.push({ id: doc.id, title: doc.title, created_at: doc.created_at, count: doc.count });
    }
    out.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return out;
  } catch { return []; }
}

async function readDigest(id) {
  if (!/^[a-z]+-[0-9T-]+$/u.test(id)) throw new Error('bad id');
  return JSON.parse(await readFile(path.join(digestDir(), id + '.json'), 'utf8'));
}

// 同一来源在 DEDUPE_WINDOW_MS 内只允许抓一次。
// dsh-feeds 可能同时被多个 profile 加载（web 3081 + feedsdev 3082），每个进程各有定时器，
// 到点会各抓一遍，所以用磁盘文件跨进程协调，手动点「抓取」也受同一窗口约束：
//   <source>.running  运行锁（O_EXCL 创建），表示此刻有进程正在抓；
//   <source>.last     最近一次成功抓取的记录 { at, id }，用于 10 分钟窗口。
// 两个文件分开，完成写 last 再删 running，不会互相覆盖。
const DEDUPE_WINDOW_MS = 10 * 60 * 1000;
// 一次正常抓取最长约 3 分钟；运行锁超过这个时间还在，视为上次进程被杀留下的。
const STALE_LOCK_MS = 5 * 60 * 1000;
function runningPath(source) { return path.join(dataDir(), source + '.running'); }
function lastPath(source) { return path.join(dataDir(), source + '.last'); }

async function readJsonFile(fp) {
  try {
    const st = JSON.parse(await readFile(fp, 'utf8'));
    return st && typeof st.at === 'number' ? st : null;
  } catch { return null; }
}

function skipRun(source, last) {
  return { ok: false, skipped: true, lastAt: last ? new Date(last.at).toISOString() : null, lastId: last?.id || null };
}

async function acquireRun(source, { force = false } = {}) {
  await mkdir(dataDir(), { recursive: true, mode: 0o700 });
  const now = Date.now();
  const last = await readJsonFile(lastPath(source));
  if (!force && last?.id && now - last.at < DEDUPE_WINDOW_MS) return skipRun(source, last);

  const fp = runningPath(source);
  let handle;
  try {
    handle = await open(fp, 'wx');
  } catch (e) {
    if (e?.code !== 'EEXIST') throw e;
    const st = await stat(fp).catch(() => null);
    const age = st ? now - st.mtimeMs : Infinity;
    if (!force && age < STALE_LOCK_MS) return skipRun(source, last); // 另一个进程正在抓
    // 残留的运行锁：直接接管。
    await writeFile(fp, JSON.stringify({ at: now }));
    return { ok: true, release: () => unlink(fp).catch(() => {}) };
  }
  try {
    await handle.writeFile(JSON.stringify({ at: now }));
  } finally { await handle.close(); }
  return { ok: true, release: () => unlink(fp).catch(() => {}) };
}

async function recordRun(source, id) {
  await writeFile(lastPath(source), JSON.stringify({ at: Date.now(), id }), { mode: 0o600 }).catch(() => {});
}

async function readJson(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));




}

export const inject = ['webServer', 'llm'];

export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix', path: API,
    handler: async (req, res) => {
      try {
        const url = new URL(req.url, 'http://localhost');
        const route = url.pathname.slice(API.length) || '/';
        if (route === '/config' && req.method === 'GET') return send(res, 200, publicConfig(await loadConfig()));
        if (route === '/config' && req.method === 'POST') {
          const incoming = await readJson(req);
          const next = mergeSecrets(incoming, await loadConfig());
          await saveConfig(next);
          return send(res, 200, { ok: true });
        }
        if (route === '/digests' && req.method === 'GET') {
          return send(res, 200, await listDigests(url.searchParams.get('source') || 'weibo'));
        }
        if (route === '/digest' && req.method === 'GET') {
          return send(res, 200, await readDigest(url.searchParams.get('id') || ''));
        }
        if (route === '/run' && req.method === 'POST') {
          const body = await readJson(req);
          const src = body.source === 'x' ? 'x' : 'weibo';
          const cfg = await loadConfig();
          const gate = await acquireRun(src, { force: body.force === true });
          if (!gate.ok) {
            return send(res, 200, {
              ok: true, skipped: true, source: src,
              message: '最近 10 分钟内已抓取过' + (src === 'x' ? ' X' : '微博') + '，已跳过重复抓取',
              lastAt: gate.lastAt, lastId: gate.lastId,
            });
          }
          try {
            const items = src === 'x' ? await collectX(cfg) : await collectWeibo(cfg);
            const summary = await summarize(ctx, cfg, src, items);
            const meta = await saveDigest(src, items, summary);
            await pruneDigests(src, cfg.retentionDays);
            await recordRun(src, meta.id);
            return send(res, 200, { ok: true, ...meta });
          } finally { await gate.release(); }
        }
        return send(res, 404, { error: 'not found' });
      } catch (e) {
        return send(res, 500, { error: String(e?.message || e) });
      }
    },
  }), 'dsh-feeds api');

  const lastRun = new Map();
  const timer = setInterval(async () => {
    try {
      const cfg = await loadConfig();
      const now = new Date();
      const hm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      if (!(cfg.schedule.times || []).includes(hm)) return;
      if (lastRun.get(hm)) return;
      lastRun.set(hm, true);
      for (const source of ['weibo', 'x']) {
        // 跨进程去重：另一个 profile 已经在这个窗口里抓过就跳过，避免同一时间生成多份简报。
        const gate = await acquireRun(source).catch((e) => { console.error('[dsh-feeds] dedupe lock failed', source, e); return { ok: true, release: () => {} }; });
        if (!gate.ok) { console.log('[dsh-feeds] scheduled run skipped', source, 'last at', gate.lastAt); continue; }
        try {
          const items = source === 'x' ? await collectX(cfg) : await collectWeibo(cfg);
          const summary = await summarize(ctx, cfg, source, items);
          const meta = await saveDigest(source, items, summary);
          await pruneDigests(source, cfg.retentionDays);
          await recordRun(source, meta.id);
        } catch (e) { console.error('[dsh-feeds] scheduled run failed', source, e); }
        finally { await gate.release(); }
      }
    } catch {}
  }, 30000);
  ctx.effect(() => () => clearInterval(timer));
}