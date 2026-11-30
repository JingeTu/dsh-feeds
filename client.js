window.__ModuleLoader__.load({
  id: 'dsh-feeds',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const API = 'dsh-feeds/api';

    const S = {
      overlay: { position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', flexDirection: 'column',
                 background: 'Canvas', color: 'CanvasText', boxSizing: 'border-box',
                 // 用 dvh 而不是 100%：移动端浏览器地址栏/工具栏收放时 100% 会按布局视口算，
                 // 面板会比可视区高，底部的工具条被推到屏幕外——这正是「没贴底」的成因之一。
                 height: '100dvh', maxWidth: '100vw', overflowX: 'hidden' },
      bar: { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', minWidth: 0,
             borderBottom: '1px solid rgba(127,127,127,.3)', boxSizing: 'border-box', flexWrap: 'wrap' },
      close: { width: 44, height: 44, flex: '0 0 44px', borderRadius: '50%', border: '1px solid rgba(127,127,127,.35)',
               background: 'transparent', color: 'inherit', fontSize: 24, lineHeight: 1, padding: 0,
               display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxSizing: 'border-box' },
      tab: (on) => ({ padding: '7px 12px', borderRadius: 8, cursor: 'pointer', fontSize: 14,
                      border: '1px solid rgba(127,127,127,.25)', fontWeight: on ? 700 : 400,
                      background: 'transparent', color: 'inherit' }),
      small: { padding: '6px 10px', borderRadius: 8, border: '1px solid rgba(127,127,127,.3)',
               background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 13 },
      body: { flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '12px 16px 48px', maxWidth: 820,
              width: '100%', margin: '0 auto', boxSizing: 'border-box', minWidth: 0,
              overflowWrap: 'anywhere', wordBreak: 'break-word' },
      // 详情页用：padding 去掉底部留白，改由下方固定的 askBar 自己撑开。
      // 关键——sticky 的吸附边界是滚动容器的 padding box，只要这里留着 48px 的
      // bottom padding，滚到底时工具条就会提前 48px 停住，在手机上表现为「没贴底」。
      bodyDigest: { paddingBottom: 0 },
      item: { display: 'block', width: '100%', textAlign: 'left', padding: '10px 12px', margin: '6px 0',
              borderRadius: 10, border: '1px solid rgba(127,127,127,.25)', background: 'transparent',
              color: 'inherit', cursor: 'pointer', boxSizing: 'border-box' },
      meta: { fontSize: 12, opacity: .6, marginTop: 2 },
      field: { display: 'block', width: '100%', margin: '6px 0 12px', padding: '8px 10px', borderRadius: 8,
               border: '1px solid rgba(127,127,127,.35)', background: 'transparent', color: 'inherit',
               boxSizing: 'border-box', font: 'inherit' },
      label: { display: 'block', fontSize: 13, opacity: .75, marginTop: 10 },
      post: { padding: '10px 0', borderBottom: '1px solid rgba(127,127,127,.18)', lineHeight: 1.65, fontSize: 15,
              overflowWrap: 'anywhere', wordBreak: 'break-word', maxWidth: '100%', minWidth: 0 },
      text: { overflowWrap: 'anywhere', wordBreak: 'break-word', maxWidth: '100%' },
      link: { color: '#1d9bf0', textDecoration: 'none', wordBreak: 'break-all' },
      // 不依赖 sticky（移动端上 sticky 贴底会受滚动容器 padding / 动态视口影响），
      // 改为滚动区直接 flex-end 对齐、自身不伸缩，天然压在 body 底部。
      askBar: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
                flex: '0 0 auto', marginTop: 'auto', position: 'relative', zIndex: 2,
                padding: '10px 4px calc(10px + env(safe-area-inset-bottom, 0px))',
                background: 'Canvas', borderTop: '1px solid rgba(127,127,127,.3)', boxSizing: 'border-box' },
      primary: { padding: '7px 14px', borderRadius: 8, cursor: 'pointer', fontSize: 14, fontWeight: 600,
                 border: '1px solid rgba(127,127,127,.3)', background: '#1d9bf0', color: '#fff' },
    };

    // ── 把简报内容送进对话 ───────────────────────────────────────────────────
    // 实现说明（2026-11-30）：不自己造聊天界面，复用宿主会话。
    //   1. ctx.uiSession.current  = 当前视图绑定的会话（mainView 保留计数>0 的那个）
    //   2. ctx.sessions.scope(id) = 该会话的作用域 ctx
    //   3. conversation.input.requestDraftInitialization(binding, {prompt})
    //      = 把文本填进那个会话的输入框（不直接发送，用户还能改）
    // requestDraftInitialization 在以下情况会拒绝，需要如实回报，不能假装成功：
    //   'preserved' — 输入框里已有未发送的草稿，为免覆盖用户正在写的东西，不写
    //   'blocked'   — 正在发送/正在裁决，暂时不接受
    const ASK_QUOTE_LIMIT = 600;
    // 不再按「条数」设硬闸门（微博简报常有一百多条，那样按钮几乎永远点不了）。
    // 改成按字符总量控制：摘要约 6500 字本身就值得问，而 146 条原文要 3 万字符。
    // 超标不再禁用按钮，而是只在提示里说明规模，让用户自己判断——按钮永远可点。
    const ASK_SOFT_CHARS = 24000;

    /** 当前视图上的会话 id；拿不到（比如没有打开会话）返回 undefined。 */
    function currentSessionId(ctx) {
      try {
        const cur = ctx.get('uiSession')?.current?.getSnapshot?.();
        if (cur && cur.key) return cur.key;
      } catch { /* 服务形态变化时退回下面的写法 */ }
      try {
        const byId = ctx.get('sessions')?.list?.getSnapshot?.()?.byId || {};
        return Object.values(byId).find(r => (r?.retainedBy?.mainView ?? 0) > 0)?.id;
      } catch { return undefined; }
    }

    function trimQuote(text) {
      const s = String(text || '').replace(/\s+/g, ' ').trim();
      return s.length > ASK_QUOTE_LIMIT ? s.slice(0, ASK_QUOTE_LIMIT) + '…' : s;
    }

    /**
     * 拼引用块：标题 +（可选）LLM 摘要 +（可选）帖子，最后留一行写问题。
     * 摘要不做行内压缩，保留它原有的 Markdown 结构（##/- 列表），可读性重要得多。
     * @param {object} digest
     * @param {object[]} items 选中的帖子
     * @param {boolean} includeSummary 是否带上顶部摘要
     */
    function buildAskPrompt(digest, items, includeSummary) {
      const title = digest?.title || '简报';
      const kind = digest?.source === 'x' ? 'X' : '微博';
      // 标题本身通常已含平台名（"X 简报"），只在缺平台时补上，避免出现「X 简报（X 摘要）」
      const head = '> **' + title + '**' + (title.includes(kind) ? '' : '（' + kind + '）');
      const lines = [head];

      const summary = String(digest?.summary || '').trim();
      if (includeSummary && summary) {
        lines.push('>');
        lines.push('> 【简报摘要】');
        // 逐行加 > 前缀，保持摘要原有的换行与列表结构
        summary.split('\n').forEach(l => lines.push(l.trim() === '' ? '>' : '> ' + l));
      }

      if (items.length) {
        lines.push('>');
        lines.push('> 【原文 ' + items.length + ' 条】');
        items.forEach((p, i) => {
          const when = p.time ? new Date(p.time).toLocaleString('zh-CN') : '';
          lines.push('>');
          lines.push('> ' + (i + 1) + '. @' + (p.author || '?') + (when ? ' · ' + when : '') + '：' + trimQuote(p.text));
          if (p.url) lines.push('>    原文：' + p.url);
        });
      }

      const what = includeSummary && summary && items.length ? '上面的摘要和原文'
        : includeSummary && summary ? '上面的摘要'
        : items.length > 1 ? '上面这几条原文' : '上面这条原文';
      lines.push('');
      lines.push('关于' + what + '，我想问：');
      lines.push('');
      return lines.join('\n');
    }

    /**
     * 尝试把 prompt 送进当前会话的输入框。
     * @returns {{ok: true, sessionId: string} | {ok: false, reason: 'no-session'|'preserved'|'blocked'|'error', message: string}}
     */
    function askIntoConversation(ctx, prompt) {
      const sessions = ctx.get('sessions');
      const conversation = ctx.get('conversation');
      if (!sessions || !conversation) return { ok: false, reason: 'error', message: '对话服务不可用' };
      const sessionId = currentSessionId(ctx);
      if (!sessionId) return { ok: false, reason: 'no-session', message: '还没有打开会话' };
      const binding = sessions.binding(sessionId);
      if (!binding) return { ok: false, reason: 'error', message: '会话未就绪，请稍后再试' };
      try {
        const result = conversation.input.requestDraftInitialization(binding, { prompt });
        if (result === 'applied') return { ok: true, sessionId };
        if (result === 'preserved') return { ok: false, reason: 'preserved', message: '输入框里已有未发送的草稿，为免覆盖没有写入。请先发送或清空，再点一次「问」。' };
        return { ok: false, reason: 'blocked', message: '输入框正在发送中，请稍后再试' };
      } catch (e) {
        return { ok: false, reason: 'error', message: '填入失败：' + (e?.message || e) };
      }
    }

    async function api(path, opts) {
      const res = await fetch(API + path, { cache: 'no-store', ...opts,
        headers: { 'content-type': 'application/json', ...(opts?.headers || {}) } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
      return data;
    }

    function inline(text) {
      const out = [];
      const re = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g;
      let last = 0, m, k = 0;
      while ((m = re.exec(text)) !== null) {
        if (m.index > last) out.push(text.slice(last, m.index));
        const tok = m[0];
        if (tok.startsWith("**")) out.push(h("strong", { key: "b" + k++ }, tok.slice(2, -2)));
        else {
          const mm = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
          out.push(mm ? h("a", { key: "a" + k++, href: mm[2], target: "_blank", rel: "noopener noreferrer", style: S.link }, mm[1]) : tok);
        }
        last = m.index + tok.length;
      }
      if (last < text.length) out.push(text.slice(last));
      return out;
    }

    function Markdown({ text }) {
      const lines = String(text || "").split("\n");
      const blocks = [];
      let list = [];
      const flush = () => {
        if (list.length) { blocks.push(h("ul", { key: "u" + blocks.length, style: { paddingLeft: 20, margin: "6px 0" } }, list)); list = []; }
      };
      lines.forEach((line, idx) => {
        const t = line.trim();
        const li = t.match(/^[-*]\s+(.*)$/);
        if (li) { list.push(h("li", { key: idx, style: { margin: "4px 0", overflowWrap: "anywhere", wordBreak: "break-word" } }, inline(li[1]))); return; }
        flush();
        if (!t) return;
        const h2 = t.match(/^##\s+(.*)$/);
        if (h2) { blocks.push(h("h3", { key: idx, style: { fontSize: 17, margin: "18px 0 8px" } }, inline(h2[1]))); return; }
        const h1 = t.match(/^#\s+(.*)$/);
        if (h1) { blocks.push(h("h2", { key: idx, style: { fontSize: 19, margin: "12px 0 8px" } }, inline(h1[1]))); return; }
        const quote = t.match(/^>\s?(.*)$/);
        if (quote) { blocks.push(h("blockquote", { key: idx, style: { margin: "8px 0", padding: "4px 12px", borderLeft: "3px solid rgba(127,127,127,.4)", opacity: .8 } }, inline(quote[1]))); return; }
        blocks.push(h("p", { key: idx, style: { margin: "6px 0", overflowWrap: "anywhere", wordBreak: "break-word" } }, inline(t)));
      });
      flush();
      return h("div", null, blocks);
    }

    const PRESETS = {
  "weibo": {
    "groups": [
      {
        "id": "media",
        "title": "媒体",
        "accounts": [
          {
            "uid": "3996876140",
            "name": "机器之心Pro"
          },
          {
            "uid": "6105753431",
            "name": "量子位"
          },
          {
            "uid": "5703921756",
            "name": "新智元"
          },
          {
            "uid": "2118746300",
            "name": "雷峰网leiphone"
          },
          {
            "uid": "7307132662",
            "name": "硅星人Pro"
          },
          {
            "uid": "1644027280",
            "name": "42号车库"
          },
          {
            "uid": "6367828723",
            "name": "车东西"
          },
          {
            "uid": "7598386911",
            "name": "智能车参考"
          },
          {
            "uid": "6305014766",
            "name": "余建约-建约EV预测"
          },
          {
            "uid": "1594988364",
            "name": "电动星球蟹老板"
          },
          {
            "uid": "1610902042",
            "name": "新出行贺磊"
          }
        ]
      },
      {
        "id": "auto",
        "title": "车企 / 自动驾驶",
        "accounts": [
          {
            "uid": "3615027564",
            "name": "特斯拉"
          },
          {
            "uid": "5710264970",
            "name": "小鹏汽车"
          },
          {
            "uid": "6001272153",
            "name": "理想汽车"
          },
          {
            "uid": "5675889356",
            "name": "蔚来"
          },
          {
            "uid": "7348572943",
            "name": "华为乾崑智能汽车解决方案"
          },
          {
            "uid": "5704666369",
            "name": "地平线HorizonRobotics"
          },
          {
            "uid": "6426067512",
            "name": "文远知行WeRide"
          },
          {
            "uid": "6356587079",
            "name": "小马智行PonyAI"
          },
          {
            "uid": "6508039733",
            "name": "Momenta"
          },
          {
            "uid": "6698937479",
            "name": "元戎启行DeepRoute"
          },
          {
            "uid": "6667548864",
            "name": "大疆车载"
          },
          {
            "uid": "7508428779",
            "name": "毫末智行"
          },
          {
            "uid": "7408473088",
            "name": "轻舟智航QCraft"
          }
        ]
      },
      {
        "id": "robot",
        "title": "机器人",
        "accounts": [
          {
            "uid": "1818617132",
            "name": "宇树科技"
          },
          {
            "uid": "7800251567",
            "name": "智元AGIBOT"
          },
          {
            "uid": "5864359593",
            "name": "傅利叶Fourier"
          },
          {
            "uid": "3466589544",
            "name": "优必选科技"
          },
          {
            "uid": "7898745089",
            "name": "银河通用机器人"
          },
          {
            "uid": "7959812436",
            "name": "星动纪元ROBOTERA"
          },
          {
            "uid": "5153298300",
            "name": "星海图"
          },
          {
            "uid": "6979856283",
            "name": "云深处科技"
          },
          {
            "uid": "4087035222",
            "name": "逐际动力"
          },
          {
            "uid": "9113140562",
            "name": "它石智航"
          }
        ]
      },
      {
        "id": "person",
        "title": "人物",
        "accounts": [
          {
            "uid": "1679186305",
            "name": "稚晖君"
          },
          {
            "uid": "6631964550",
            "name": "宇树王兴兴"
          }
        ]
      }
    ],
    "keywords": [
      "自动驾驶",
      "智能驾驶",
      "端到端",
      "世界模型",
      "Robotaxi",
      "具身智能",
      "人形机器人",
      "VLA",
      "灵巧手",
      "Waymo",
      "FSD",
      "Physical Intelligence",
      "Figure AI",
      "特斯拉FSD",
      "宇树",
      "智元"
    ]
  },
  "x": {
    "accounts": [
      {
        "handle": "Waymo",
        "name": "Waymo"
      },
      {
        "handle": "Tesla",
        "name": "Tesla"
      },
      {
        "handle": "Figure_robot",
        "name": "Figure"
      },
      {
        "handle": "physicalintel",
        "name": "Physical Intelligence"
      },
      {
        "handle": "UnitreeRobotics",
        "name": "Unitree"
      },
      {
        "handle": "BostonDynamics",
        "name": "Boston Dynamics"
      },
      {
        "handle": "AgilityRobotics",
        "name": "Agility Robotics"
      },
      {
        "handle": "1x_tech",
        "name": "1X"
      },
      {
        "handle": "Apptronik",
        "name": "Apptronik"
      },
      {
        "handle": "Wayve_tech",
        "name": "Wayve"
      }
    ],
    "keywords": [
      "Waymo",
      "Tesla FSD",
      "robotaxi",
      "humanoid robot",
      "embodied AI",
      "Figure AI",
      "Physical Intelligence",
      "Optimus",
      "VLA",
      "world model"
    ]
  }
};

    function PresetPicker({ cfg, onSaved, onClose }) {
      const [selW, setSelW] = React.useState(new Set((cfg?.weibo?.accounts) || []));
      const [selX, setSelX] = React.useState(new Set((cfg?.x?.accounts) || []));
      const [kwW, setKwW] = React.useState(new Set((cfg?.weibo?.keywords) || []));
      const [kwX, setKwX] = React.useState(new Set((cfg?.x?.keywords) || []));
      const [msg, setMsg] = React.useState("");
      const toggle = (set, setter, value) => {
        const next = new Set(set); next.has(value) ? next.delete(value) : next.add(value); setter(next);
      };
      async function save() {
        setMsg("保存中…");
        try {
          await api("/config", { method: "POST", body: JSON.stringify({
            weibo: { accounts: [...selW], keywords: [...kwW] },
            x: { accounts: [...selX], keywords: [...kwX] },
          }) });
          setMsg("已保存"); onSaved?.();
        } catch (e) { setMsg("保存失败：" + e.message); }
      }
      const group = (title, accounts, set, setter) => h("div", { key: title, style: { margin: "10px 0" } },
        h("div", { style: { fontWeight: 600, marginBottom: 4 } }, title),
        h("div", { style: { display: "flex", flexWrap: "wrap", gap: 10 } },
          accounts.map(a => h("label", { key: a.uid, style: { fontSize: 13, display: "flex", gap: 4, alignItems: "center" } },
            h("input", { type: "checkbox", checked: set.has(a.uid), onChange: () => toggle(set, setter, a.uid) }), a.name))));
      const keywords = (title, list, set, setter) => h("div", { key: title, style: { margin: "10px 0" } },
        h("div", { style: { fontWeight: 600, marginBottom: 4 } }, title),
        h("div", { style: { display: "flex", flexWrap: "wrap", gap: 10 } },
          list.map(k => h("label", { key: k, style: { fontSize: 13, display: "flex", gap: 4, alignItems: "center" } },
            h("input", { type: "checkbox", checked: set.has(k), onChange: () => toggle(set, setter, k) }), k))));
      return h("div", null,
        h("p", { style: { opacity: .65, fontSize: 13 } }, "勾选你关注的账号和关键词，保存后即可抓取；也可以在设置页手动填 UID。"),
        h("h3", { style: { margin: "16px 0 6px" } }, "微博"),
        PRESETS.weibo.groups.map(g => group(g.title, g.accounts, selW, setSelW)),
        keywords("微博关键词", PRESETS.weibo.keywords, kwW, setKwW),
        h("h3", { style: { margin: "16px 0 6px" } }, "X"),
        group("X 账号", PRESETS.x.accounts.map(a => ({ uid: a.handle, name: a.name })), selX, setSelX),
        keywords("X 关键词", PRESETS.x.keywords, kwX, setKwX),
        h("div", { style: { display: "flex", gap: 10, alignItems: "center", marginTop: 12 } },
          h("button", { type: "button", style: S.small, onClick: save }, "保存选择"),
          h("button", { type: "button", style: S.small, onClick: onClose }, "关闭"),
          h("span", { style: { fontSize: 13, opacity: .7 } }, msg))
      );
    }

    function Settings({ cfg, onSaved, onPresets }) {
      const [form, setForm] = React.useState(null);
      const [msg, setMsg] = React.useState('');
      React.useEffect(() => {
        if (cfg) setForm({
          weiboCookies: cfg.weibo.cookies || '',
          weiboAccounts: (cfg.weibo.accounts || []).join('\n'),
          weiboKeywords: (cfg.weibo.keywords || []).join('\n'),
          xCookies: cfg.x.cookies || '',
          xAccounts: (cfg.x.accounts || []).join('\n'),
          xKeywords: (cfg.x.keywords || []).join('\n'),
          xProxy: cfg.x.proxy || '',
          retentionDays: String(cfg.retentionDays ?? 7),
          maxItems: String(cfg.maxItems ?? 10),
          maxPerAuthor: String(cfg.maxPerAuthor ?? 1),
          blockedAuthors: (cfg.blockedAuthors || []).join('\n'),
          provider: cfg.llm.provider || '',
          model: cfg.llm.model || '',
          times: (cfg.schedule.times || []).join(', '),
        });
      }, [cfg]);
      if (!form) return h('p', { style: { opacity: .6 } }, '加载设置…');
      const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
      const lines = (s) => String(s || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
      async function save() {
        setMsg('保存中…');
        try {
          await api('/config', { method: 'POST', body: JSON.stringify({
            weibo: { cookies: form.weiboCookies, accounts: lines(form.weiboAccounts), keywords: lines(form.weiboKeywords) },
            x: { cookies: form.xCookies, accounts: lines(form.xAccounts), keywords: lines(form.xKeywords), proxy: form.xProxy.trim() },
            llm: { provider: form.provider.trim(), model: form.model.trim() },
            schedule: { times: form.times.split(',').map(x => x.trim()).filter(Boolean) },
            retentionDays: Number(form.retentionDays || 0),
            maxItems: Number(form.maxItems || 10),
            maxPerAuthor: Number(form.maxPerAuthor || 1),
            blockedAuthors: lines(form.blockedAuthors),
          }) });
          setMsg('已保存');
          onSaved?.();
        } catch (e) { setMsg('保存失败：' + e.message); }
      }
      function field(label, key, placeholder, textarea) {
        return h('div', null,
          h('label', { style: S.label }, label),
          textarea
            ? h('textarea', { style: { ...S.field, minHeight: 70 }, value: form[key], onChange: set(key), placeholder })
            : h('input', { style: S.field, value: form[key], onChange: set(key), placeholder })
        );
      }
      return h('div', null,
        h('p', { style: { opacity: .65, fontSize: 13 } },
          '凭据只保存在本机 DSH_HOME/integrations/dsh-feeds/config.json（600），不会随插件发布。'),
        field('微博 Cookie', 'weiboCookies', 'SUB=...; SUBP=...', true),
        field('微博账号 UID（每行一个）', 'weiboAccounts', '3996876140', true),
        field('微博关键词（每行一个）', 'weiboKeywords', '自动驾驶', true),
        field('X Cookie', 'xCookies', 'auth_token=...; ct0=...', true),
        field('X 账号 / 列表（每行一个）', 'xAccounts', '', true),
        field('X 关键词（每行一个）', 'xKeywords', 'Waymo', true),
        field('LLM provider', 'provider', 'opencode-go'),
        field('LLM model', 'model', 'deepseek-v4.1-flash'),
        field('每日抓取时间（逗号分隔）', 'times', '12:00, 18:00'),
        field('每份简报条数', 'maxItems', '10'),
        field('每账号最多条数', 'maxPerAuthor', '1'),
        field('屏蔽账号（每行一个，忽略 @）', 'blockedAuthors', 'wu2198', true),
        field('保留天数（0 = 不限）', 'retentionDays', '7'),
        h('div', { style: { display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 } },
          h('button', { type: 'button', style: S.small, onClick: save }, '保存设置'),
          h('button', { type: 'button', style: S.small, onClick: onPresets }, '预设账号'),
          h('span', { style: { fontSize: 13, opacity: .7 } }, msg)
        )
      );
    }

    function FeedApp({ onClose, ctx }) {
      const [tab, setTab] = React.useState('weibo');
      const [view, setView] = React.useState('list');
      const [list, setList] = React.useState(null);
      const [digest, setDigest] = React.useState(null);
      const [cfg, setCfg] = React.useState(null);
      const [err, setErr] = React.useState('');
      // 提问相关：sel 为已勾选的帖子下标；withSummary 表示是否也带上顶部摘要（默认不带）。
      // 默认不勾：摘要约 6.5k 字，多数时候用户只想问选中的几条原文，
      // 摘要想带上时再勾一下。「只问摘要」/「对整份简报提问」两个按钮不受此开关影响。
      const [sel, setSel] = React.useState(new Set());
      const [withSummary, setWithSummary] = React.useState(false);
      const [notice, setNotice] = React.useState(null);
      // busy 记录每个来源各自是否在抓：微博逐个请求 36 个账号 + 16 个关键词要约 1~2 分钟，
      // 不能因为切到 X 标签就让按钮恢复成「抓取」、也不能让 X 的完成把微博的进度覆盖掉。
      const [busy, setBusy] = React.useState({ weibo: false, x: false });

      const loadList = React.useCallback(async (source) => {
        setList(null); setErr('');
        try { setList(await api('/digests?source=' + source)); }
        catch (e) { setErr(e.message); }
      }, []);

      React.useEffect(() => { loadList(tab); }, [tab, loadList]);
      React.useEffect(() => { api('/config').then(c => { setCfg(c); if (!(c.weibo.accounts||[]).length && !(c.weibo.keywords||[]).length && !(c.x.accounts||[]).length) setView('presets'); }).catch(() => {}); }, []);

      async function run(source) {
        if (busy[source]) return;
        setBusy(b => ({ ...b, [source]: true })); setErr('');
        try {
          const res = await api('/run', { method: 'POST', body: JSON.stringify({ source }) });
          // 10 分钟防重：刚抓过或另一个 profile 刚抓过时，服务端返回 skipped。
          setErr(res?.skipped ? (res.message || '最近抓取过，已跳过') : '');
        } catch (e) { setErr(e.message); }
        finally { setBusy(b => ({ ...b, [source]: false })); loadList(tab); }
      }
      async function open(item) {
        setErr('');
        setSel(new Set()); setWithSummary(false); setNotice(null);
        try { setDigest(await api('/digest?id=' + encodeURIComponent(item.id))); }
        catch (e) { setErr(e.message); }
      }

      const posts = (digest?.items || []);
      const hasSummary = String(digest?.summary || '').trim() !== '';
      const toggleSel = (i) => {
        const next = new Set(sel); next.has(i) ? next.delete(i) : next.add(i);
        setSel(next); setNotice(null);
      };

      /**
       * 把内容填入当前会话的输入框。
       * mode: 'summary' 只发摘要｜'all' 摘要+全部原文｜'sel' 摘要(按勾选)+选中原文
       */
      function ask(mode, indices) {
        const includeSummary = mode === 'summary' ? true : (mode === 'all' ? true : withSummary);
        let picked;
        if (mode === 'summary') picked = [];
        else if (mode === 'all') picked = posts.map((_, i) => i);
        else picked = (indices || []).slice().filter(i => posts[i] !== undefined);

        if (!picked.length && !(includeSummary && hasSummary)) {
          setNotice({ ok: false, message: '没有可引用的内容——请勾选帖子，或打开「含摘要」' });
          return;
        }
        const prompt = buildAskPrompt(digest, picked.map(i => posts[i]), includeSummary);
        const res = askIntoConversation(ctx, prompt);
        if (res.ok) {
          // 成功：关掉面板，让用户看到输入框里的引用和待填的问题
          setNotice(null);
          onClose?.();
        } else if (res.reason === 'no-session') {
          setNotice({ ok: false, message: '还没有打开会话——先在左侧新建或选中一个会话，再回来点「提问」' });
        } else {
          setNotice({ ok: false, message: res.message });
        }
      }

      /** 估算当前选择会占多少字符，用于提示规模（不拦截，只告知）。 */
      function askSizeHint() {
        const n = sel.size;
        const summaryLen = withSummary && hasSummary ? String(digest?.summary || '').length : 0;
        const itemsLen = [...sel].reduce((sum, i) => sum + Math.min(String(posts[i]?.text || '').length, ASK_QUOTE_LIMIT) + 80, 0);
        const total = summaryLen + itemsLen;
        if (!total) return '';
        const parts = [];
        if (summaryLen) parts.push('摘要');
        if (n) parts.push(`${n} 条原文`);
        return `${parts.join(' + ')} · 约 ${Math.round(total / 1000)}k 字符` + (total > ASK_SOFT_CHARS ? '（较长）' : '');
      }

      return h('div', { style: S.overlay },
        h('div', { style: S.bar },
          h('button', { type: 'button', style: S.close, onClick: onClose, title: '关闭' }, '×'),
          h('button', { type: 'button', style: S.tab(tab === 'weibo'), onClick: () => { setTab('weibo'); setDigest(null); } }, '微博'),
          h('button', { type: 'button', style: S.tab(tab === 'x'), onClick: () => { setTab('x'); setDigest(null); } }, 'X'),
          h('span', { style: { flex: 1 } }),
          h('button', { type: 'button', style: S.small, onClick: () => setView(view === 'list' ? 'settings' : 'list') },
            view === 'list' ? '设置' : '返回'),
          h('button', { type: 'button', style: S.small, onClick: () => run(tab), disabled: busy[tab] },
            busy[tab] ? '抓取中…' : (tab === 'weibo' ? '抓取微博' : '抓取 X'))
        ),
        h('div', { style: digest && view === 'list' ? { ...S.body, ...S.bodyDigest, display: 'flex', flexDirection: 'column' } : S.body },
          err ? h('p', { style: { color: 'tomato' } }, err) : null,
          view === 'presets' ? h(PresetPicker, { cfg, onSaved: () => { api('/config').then(setCfg); loadList(tab); }, onClose: () => setView('list') }) :
          view === 'settings' ? h(Settings, { cfg, onSaved: () => api('/config').then(setCfg), onPresets: () => setView('presets') }) :
          digest ?
            h('div', { style: { display: 'flex', flexDirection: 'column', flex: '1 1 0%', minHeight: 0 } },
              // 滚动区：只有内容滚动，工具条留在外面，保证永远贴底。
              // 必须写死 flexBasis:0 + minHeight:0，否则内容高时把工具条挤成 0 高。
              h('div', { style: { flex: '1 1 0%', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overflowWrap: 'anywhere', wordBreak: 'break-word' } },
              h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' } },
                h('button', { type: 'button', style: S.small, onClick: () => { setDigest(null); setSel(new Set()); setNotice(null); } }, '返回列表'),
                h('strong', { style: { minWidth: 0 } }, digest.title),
                h('span', { style: { flex: 1 } }),
                // 不再因条数禁用：整份提问就是「摘要 + 全部原文」，由用户自己决定
                h('button', { type: 'button', style: S.small, onClick: () => ask('all'),
                  title: `引用摘要 + 全部 ${posts.length} 条原文` }, '对整份简报提问'),
                hasSummary ? h('button', { type: 'button', style: S.small, onClick: () => ask('summary'),
                  title: '只引用顶部摘要（最省上下文）' }, '只问摘要') : null
              ),
              notice ? h('p', { style: { color: 'tomato', fontSize: 13, margin: '4px 0' } }, notice.message) : null,
              // 摘要本身是一个可选的提问对象：勾选框跟它的标题放在一起，
              // 让「这段整理过的内容也能选中」这件事一目了然。
              // 摘要始终完整可读——它不会「失效」，只是暂时不参与这次提问。
              // 所以用左侧状态条 + 淡描述表达选中与否，绝不用 opacity 把正文调灰：
              // 那看起来像被禁用，用户还得眯着眼读。
              hasSummary ? h('div', { style: { margin: '10px 0 4px', padding: '8px 10px 8px 12px', borderRadius: 8,
                border: '1px solid rgba(127,127,127,.28)',
                borderLeft: withSummary ? '3px solid #1d9bf0' : '3px solid rgba(127,127,127,.3)',
                background: withSummary ? 'rgba(29,155,240,.05)' : 'transparent' } },
                h('label', { style: { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer',
                  fontSize: 13, fontWeight: 600, marginBottom: 6 } },
                  h('input', { type: 'checkbox', checked: withSummary, style: { flex: '0 0 auto', margin: 0 },
                    onChange: () => { setWithSummary(v => !v); setNotice(null); }, 'aria-label': '选中摘要' }),
                  '简报摘要',
                  h('span', { style: { fontWeight: 400, fontSize: 12, opacity: .6 } },
                    withSummary ? '已包含在提问中' : '要一并提问请勾选（默认不含）')
                ),
                h('div', null, h(Markdown, { text: digest.summary }))
              ) : null,
              // 选中的帖子与摘要用同一套视觉语言：左侧蓝色状态条 + 淡背景。
              // 未选中时保持原样（不调暗），两者在同一屏里读起来才一致。
              (digest.items || []).map((p, i) => h('div', { key: i, style: { ...S.post, borderRadius: sel.has(i) ? 8 : 0,
                ...(sel.has(i) ? { background: 'rgba(29,155,240,.06)', borderLeft: '3px solid #1d9bf0',
                  paddingLeft: 9, paddingRight: 8 } : { borderLeft: '3px solid transparent', paddingLeft: 9 }) } },
                h('div', { style: S.text }, p.text),
                h('div', { style: { ...S.meta, ...S.text, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                  h('input', { type: 'checkbox', checked: sel.has(i), onChange: () => toggleSel(i), style: { flex: '0 0 auto', margin: 0 }, 'aria-label': '选中这条' }),
                  h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', style: S.link }, '@' + p.author),
                  h('span', { style: { minWidth: 0 } }, '· ' + new Date(p.time).toLocaleString()),
                  h('span', { style: { flex: 1 } }),
                  h('button', { type: 'button', style: S.small, onClick: () => ask('sel', [i]), title: '把这条引用进对话，然后提问' }, '问')
                )
              )),
              h('div', { style: S.askBar },
                h('span', { style: { fontSize: 13, opacity: .7, minWidth: 0 } },
                  sel.size ? `已选 ${sel.size} 条${withSummary && hasSummary ? ' + 摘要' : ''}`
                    : (withSummary && hasSummary ? '已含摘要，勾选帖子可叠加' : '勾选帖子可组合提问')),
                h('span', { style: { flex: 1 } }),
                // 只要还有可引用的东西（摘要或勾选）就能问，不设条数闸门
                h('button', { type: 'button', style: { ...S.primary, opacity: (sel.size || (withSummary && hasSummary)) ? 1 : .5 },
                  disabled: !sel.size && !(withSummary && hasSummary),
                  title: askSizeHint(), onClick: () => ask('sel', [...sel]) }, '提问')
              )
            ),
            ) :
          (list ? list.map(it => h('button', { key: it.id, type: 'button', style: S.item, onClick: () => open(it) },
            h('div', { style: { fontWeight: 600 } }, it.title),
            h('div', { style: S.meta }, (it.count || 0) + ' 条')
          )) : h('p', { style: { opacity: .6 } }, '加载中…'))
        )
      );
    }

    function Entry({ ctx }) {
      const [open, setOpen] = React.useState(false);
      return open ? h(FeedApp, { onClose: () => setOpen(false), ctx })
        : h('button', { type: 'button', onClick: () => setOpen(true), style: { ...S.small, margin: '6px 10px' } }, '简报');
    }

    return {
      // uiSession/sessions/conversation 用于「提问」把简报引用进当前会话；
      // 这三者都是宿主公开服务，缺任何一个插件整体不加载，比运行时静默失败好排查。
      inject: ['slots', 'sessions', 'conversation', 'uiSession'],
      apply(ctx) {
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action', id: 'dsh-feeds', order: 10,
        }, (props) => h(Entry, { ...props, ctx })));
      },
    };
  },
});
