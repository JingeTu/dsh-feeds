import asyncio, json, sys
from twscrape import API, gather


def normalize(t):
    return {
        "id": str(t.id),
        "author": getattr(getattr(t, "user", None), "username", "") or "",
        "text": (getattr(t, "rawContent", "") or "").strip(),
        "url": getattr(t, "url", "") or ("https://x.com/i/status/" + str(t.id)),
        "time": t.date.isoformat() if getattr(t, "date", None) else "",
        "likes": int(getattr(t, "likeCount", 0) or 0),
    }


async def main():
    cfg = json.load(sys.stdin)
    api = API(cfg["db"], proxy=cfg.get("proxy") or None)
    await api.pool.add_account_cookies("main", cfg["cookies"])
    limit = int(cfg.get("limit", 20))
    seen, out = set(), []

    def add(t):
        item = normalize(t)
        if item["id"] in seen:
            return
        seen.add(item["id"])
        out.append(item)

    for kw in cfg.get("keywords", []):
        try:
            for t in await gather(api.search(kw, limit=limit)):
                add(t)
        except Exception as exc:
            print("search failed: %s" % exc, file=sys.stderr)

    for acct in cfg.get("accounts", []):
        try:
            if str(acct).isdigit():
                tweets = await gather(api.user_tweets(int(acct), limit=limit))
            else:
                user = await api.user_by_login(str(acct).lstrip("@"))
                tweets = await gather(api.user_tweets(user.id, limit=limit))
            for t in tweets:
                add(t)
        except Exception as exc:
            print("account failed: %s" % exc, file=sys.stderr)

    out.sort(key=lambda x: x["time"], reverse=True)
    # 不在 Python 侧截断：条数与排序统一交给 index.js 的 rankByEngagement，
    # 微博和 X 用同一套规则，避免两边行为不一致。
    json.dump(out, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    asyncio.run(main())
