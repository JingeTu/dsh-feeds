# dsh-feeds

DeepSeek Harness plugin: a native **Weibo / X digest** panel inside DSH.

- **No credentials are shipped.** Cookies, accounts, keywords and the LLM route are configured in the plugin settings and stored locally at
  `$DSH_HOME/integrations/dsh-feeds/config.json` (mode `600`).
- **Weibo** is collected in Node from `m.weibo.cn` with the user's cookie.
- **X** is collected by a Python sidecar using [twscrape](https://github.com/vladkens/twscrape). On first X run the plugin creates a private venv under
  `$DSH_HOME/integrations/dsh-feeds/venv` and `pip install twscrape`. Python 3.10+ is required.
- Digests are stored as local JSON files under `$DSH_HOME/integrations/dsh-feeds/digests`.

## Install

From git:

```bash
dsh plugin --profile <profile> add github:JingeTu/dsh-feeds
```

Then add `dsh-feeds` to the profile's `dsh.profile.bundles` in `package.json`.

## Market index

```text
https://dsh.ali/plugin-market/index.json
```

Add that URL to DSH's plugin market index settings.

## First run

The panel opens an account picker with preset groups (media / auto / robot / people for Weibo, and representative X accounts), plus keyword checklists. Users can also type UIDs/handles manually in Settings.

## What makes it into a digest

Not everything collected is kept. Each digest is trimmed to `maxItems` (default **40**) by

1. **engagement** — log-compressed likes/reposts/comments (reposts and comments weigh more than likes, since a like is often reflexive),
2. **a per-account cap** (`maxPerAuthor`, default **2**) — otherwise one loud account takes most of the slots,
3. **a small recency bonus** — new wins among otherwise-equal posts, but never beats a real engagement gap.

The result is re-sorted by time so the digest still reads chronologically. Weibo keeps a **12-hour** collection window; X has no client-side window (twscrape returns recent tweets).

`blockedAuthors` skips specific accounts outright. It exists because pure engagement ranking hands the top slots to whatever gets the most likes — a stock-pumping account's two empty posts ("表现出色！") carried 70% of the like weight in a measured run. Blocking is by **account**, deliberately not by text keywords: a `/净流入|涨停|估值/` filter also killed real news ("AI 再破黎曼猜想", "三星人形机器人"). Set it in Settings, one handle per line, `@` optional.

## Retention

`retentionDays` defaults to **7** days; set it to `0` to keep every digest forever.

## Settings

| Field | Meaning |
|---|---|
| 微博 Cookie | `SUB=...; SUBP=...` from a logged-in weibo.cn session |
| 微博账号 UID / 关键词 | one per line |
| X Cookie | `auth_token=...; ct0=...` |
| X 账号 / 关键词 | one per line |
| X 代理 | optional SOCKS/HTTP proxy used by twscrape |
| LLM provider / model | provider/model used with DSH's `ctx.llm` for the digest summary |
| 保留天数 | digest retention; `0` keeps all |

Use the panel's **抓取** button to collect immediately. When the configured schedule times (server local time) are reached, the plugin collects and summarizes automatically.

## Asking about a digest

You do not get a separate chat box: the panel hands the digest to **the session you already have open**, so the question carries your conversation history, the session's model, and its tools.

- Each post has a **问** button: it quotes that one post into a Markdown blockquote and leaves the caret on a `关于上面这条，我想问：` line.
- Each post has a checkbox; the sticky bar at the bottom asks about everything you ticked at once.
- **对整份简报提问** quotes the whole digest — only offered when it fits under the per-ask limit.

The text is written into the current session's composer as a **draft**, not sent: you add your question and press Enter yourself. The panel then closes so you can see it. If the composer already holds an unsent draft, nothing is overwritten and the panel says so.

Guards:

- `ASK_QUOTE_LIMIT` (600 chars) truncates any single post.
- `ASK_MAX_ITEMS` (30) caps one ask — a full Weibo digest can run to 146 posts / ~20k tokens, which would swamp the context. Rather than silently dropping posts, the panel refuses and asks you to narrow the selection.

Requires the host's `uiSession`, `sessions`, and `conversation` client services.

## Status

- Node Weibo collector: working
- X twscrape sidecar with auto-venv: working
- Native React list/detail UI: working
- LLM summarization through DSH's current model: working
- Scheduled runs at the configured times: working
- Ask-about-digest into the current session: working

## License

MIT
