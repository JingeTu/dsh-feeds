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

## Status

- Node Weibo collector: working
- X twscrape sidecar with auto-venv: working
- Native React list/detail UI: working
- LLM summarization through DSH's current model: working
- Scheduled runs at the configured times: working

## License

MIT
