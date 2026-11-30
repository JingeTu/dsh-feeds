window.__ModuleLoader__.load({
  id: 'dsh-feeds',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const API = 'dsh-feeds/api';

    const S = {
      overlay: { position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', flexDirection: 'column',
                 background: 'Canvas', color: 'CanvasText', boxSizing: 'border-box',
                 maxWidth: '100vw', overflowX: 'hidden' },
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
    };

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
        field('保留天数（0 = 不限）', 'retentionDays', '7'),
        h('div', { style: { display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 } },
          h('button', { type: 'button', style: S.small, onClick: save }, '保存设置'),
          h('button', { type: 'button', style: S.small, onClick: onPresets }, '预设账号'),
          h('span', { style: { fontSize: 13, opacity: .7 } }, msg)
        )
      );
    }

    function FeedApp({ onClose }) {
      const [tab, setTab] = React.useState('weibo');
      const [view, setView] = React.useState('list');
      const [list, setList] = React.useState(null);
      const [digest, setDigest] = React.useState(null);
      const [cfg, setCfg] = React.useState(null);
      const [err, setErr] = React.useState('');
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
        try { setDigest(await api('/digest?id=' + encodeURIComponent(item.id))); }
        catch (e) { setErr(e.message); }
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
        h('div', { style: S.body },
          err ? h('p', { style: { color: 'tomato' } }, err) : null,
          view === 'presets' ? h(PresetPicker, { cfg, onSaved: () => { api('/config').then(setCfg); loadList(tab); }, onClose: () => setView('list') }) :
          view === 'settings' ? h(Settings, { cfg, onSaved: () => api('/config').then(setCfg), onPresets: () => setView('presets') }) :
          digest ?
            h('div', null,
              h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 } },
                h('button', { type: 'button', style: S.small, onClick: () => setDigest(null) }, '返回列表'),
                h('strong', null, digest.title)
              ),
              digest.summary ? h(Markdown, { text: digest.summary }) : null,
              (digest.items || []).map((p, i) => h('div', { key: i, style: S.post },
                h('div', { style: S.text }, p.text),
                h('div', { style: { ...S.meta, ...S.text } },
                  h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', style: S.link }, '@' + p.author),
                  ' · ' + new Date(p.time).toLocaleString()
                )
              ))
            ) :
          (list ? list.map(it => h('button', { key: it.id, type: 'button', style: S.item, onClick: () => open(it) },
            h('div', { style: { fontWeight: 600 } }, it.title),
            h('div', { style: S.meta }, (it.count || 0) + ' 条')
          )) : h('p', { style: { opacity: .6 } }, '加载中…'))
        )
      );
    }

    function Entry() {
      const [open, setOpen] = React.useState(false);
      return open ? h(FeedApp, { onClose: () => setOpen(false) })
        : h('button', { type: 'button', onClick: () => setOpen(true), style: { ...S.small, margin: '6px 10px' } }, '简报');
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action', id: 'dsh-feeds', order: 10,
        }, Entry));
      },
    };
  },
});
