# dsh-balance-cost

A DSH (DeepSeek Harness) plugin that replaces the **token stats strip** under
the composer with **account balance remaining + this conversation's cost in CNY**.

The strip shows `Balance ¥14.77 | Cost ¥0.35` styled like the shipped stats
line (12px, theme tokens), with a hover tooltip for the breakdown (cost by
cache-hit / cache-miss / output, balance by top-up / granted).

## Install

```bash
dsh plugin --profile web add dsh-balance-cost
```

(For a local checkout: `dsh plugin --profile web add <path-to-this-package>`.)

Restart `dsh web` after installing.

## Features

- **Balance remaining**: the host face registers a same-origin route
  `/dsh-balance-cost/balance` that queries the official DeepSeek API
  `GET /user/balance`. The API key is resolved through the `credentials`
  service (`DEEPSEEK_API_KEY`) and **never leaves the process or enters the
  browser**. Refreshed every 60 seconds.
- **Conversation cost in CNY**: computed live from the `tokenUsage` session
  projection × official pricing.

## How the cost is computed

- Data: the `tokenUsage` session projection (`uncachedInputTokens` /
  `cacheReadTokens` / `cacheWriteTokens` / `outputTokens`).
- Billing (matches the official bill): cache **write** is billed at the
  cache-miss rate:
  `cost = (miss + write) × missPrice + hit × hitPrice + output × outputPrice`
- Pricing: https://api-docs.deepseek.com/quick_start/pricing

| Model | 1M input (hit) | 1M input (miss) | 1M output |
| --- | --- | --- | --- |
| deepseek-v4-flash (before 2026-08-17) | ¥0.02 | ¥1 | ¥2 |
| deepseek-v4-pro (before 2026-08-17) | ¥0.025 | ¥3 | ¥6 |
| deepseek-v4-flash · peak (9-12/14-18 Beijing) | ¥0.10 | ¥3 | ¥9 |
| deepseek-v4-flash · off-peak | ¥0.05 | ¥1.5 | ¥4.5 |
| deepseek-v4-pro · peak | ¥0.30 | ¥9 | ¥27 |
| deepseek-v4-pro · off-peak | ¥0.15 | ¥4.5 | ¥13.5 |

- Tiered pricing applies automatically from 2026-08-17 00:00 Beijing time;
  peak hours are judged in Beijing time.
- The balance route honors `DEEPSEEK_BASE_URL` (defaults to
  `https://api.deepseek.com`).

## Notes & limitations

- The cost is an **estimate**; the real bill may differ (cache-write treated
  as miss, mid-session model switches, rounding).
- The model is assumed to be `deepseek-v4-flash` (the deployment default).
  To change the default model or prices, edit `DEFAULT_MODEL` and the price
  tables at the top of `lib/client.js`.
- Balance is display-only; nothing is persisted locally.

## Layout

```
lib/index.js   host face: registers /dsh-balance-cost/balance (Node module, fetches the DeepSeek API directly)
lib/client.js  client bundle: replaces the stats cell, renders balance + cost
cordis.patch.yml   inserts the plugin row
```

## License

MIT
