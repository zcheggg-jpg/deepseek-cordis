/**
 * dsh-balance-cost — host face.
 *
 * Registers one same-origin HTTP route, `/dsh-balance-cost/balance`, that
 * answers the DeepSeek account balance. The API key is resolved through the
 * `credentials` service (the same `DEEPSEEK_API_KEY` ref the deepseek adapter
 * uses) and never leaves this process; the browser client fetches the route
 * with a plain same-origin request.
 *
 * This face is a real Node module (not the dynamic-package sandbox), so the
 * global `fetch` and `process` are available here.
 */

/** Stable Cordis plugin name. */
const name = "balance-cost";

/** The route path this package owns; must stay outside the `/plugins` prefix. */
const ROUTE_PATH = "/dsh-balance-cost/balance";

/** Public DeepSeek endpoint; `DEEPSEEK_BASE_URL` overrides it when set. */
function resolveBaseURL() {
  const override = process.env.DEEPSEEK_BASE_URL;
  return typeof override === "string" && override.length > 0 ? override : "https://api.deepseek.com";
}

/** Extract the CNY balance entry (falling back to the first available currency). */
function pickBalanceEntry(infos) {
  if (!Array.isArray(infos) || infos.length === 0) return undefined;
  return infos.find((entry) => entry && entry.currency === "CNY") ?? infos[0];
}

/** Serialize one JSON response with a no-store header. */
function sendJSON(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

/** Required services: the web server for the route, credentials for the key. */
const inject = ["webServer", "credentials"];

/** Register the balance route as a fiber effect so it is removed on stop/update. */
function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: "exact",
    path: ROUTE_PATH,
    handler: async (_req, res) => {
      try {
        const hit = await ctx.credentials.resolve("DEEPSEEK_API_KEY");
        if (hit === undefined || hit.value.length === 0) {
          sendJSON(res, 200, { ok: false, error: "no-api-key" });
          return;
        }
        const response = await fetch(`${resolveBaseURL()}/user/balance`, {
          method: "GET",
          headers: {
            authorization: `Bearer ${hit.value}`,
            accept: "application/json",
          },
        });
        const data = await response.json();
        const entry = pickBalanceEntry(data?.balance_infos);
        if (entry === undefined) {
          sendJSON(res, 200, { ok: false, error: "no-balance-info" });
          return;
        }
        sendJSON(res, 200, {
          ok: true,
          currency: entry.currency,
          total: Number(entry.total_balance),
          granted: Number(entry.granted_balance),
          toppedUp: Number(entry.topped_up_balance),
        });
      } catch (error) {
        ctx.logger?.error?.("balance-cost: balance query failed", error);
        sendJSON(res, 200, { ok: false, error: error instanceof Error ? error.message : String(error) });
      }
    },
  }), "balance-cost: balance route");
}

export { apply, inject, name };
