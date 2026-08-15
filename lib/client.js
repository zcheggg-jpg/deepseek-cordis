window.__ModuleLoader__.load({
	id: "dsh-balance-cost",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");

		// ------------------------------------------------------------------
		// DeepSeek API pricing, CNY per 1M tokens
		// (https://api-docs.deepseek.com/zh-cn/quick_start/pricing)
		// ------------------------------------------------------------------

		/** 平峰价格（2026-08-17 00:00 北京时间之前生效）。 */
		const FLAT_PRICES = {
			flash: { hit: 0.02, miss: 1, out: 2 },
			pro: { hit: 0.025, miss: 3, out: 6 }
		};
		/** 峰谷价格（2026-08-17 00:00 北京时间起生效）。 */
		const TIERED_PRICES = {
			flash: { peak: { hit: 0.1, miss: 3, out: 9 }, off: { hit: 0.05, miss: 1.5, out: 4.5 } },
			pro: { peak: { hit: 0.3, miss: 9, out: 27 }, off: { hit: 0.15, miss: 4.5, out: 13.5 } }
		};
		/** 2026-08-17 00:00 北京时间 = 2026-08-16 16:00 UTC。 */
		const NEW_PRICING_AT = Date.UTC(2026, 7, 16, 16, 0, 0);
		/** 默认模型（会话可切换模型，按 flash 估算，见 README）。 */
		const DEFAULT_MODEL = "flash";

		/** 余额查询的本包路由（host face 注册）。 */
		const BALANCE_URL = "/dsh-balance-cost/balance";

		/** 高峰时段：北京时间 9:00-12:00、14:00-18:00。 */
		function isPeakBeijing(now) {
			const bj = new Date(now.getTime() + 8 * 3600e3);
			const t = bj.getUTCHours() + bj.getUTCMinutes() / 60;
			return (t >= 9 && t < 12) || (t >= 14 && t < 18);
		}

		/**
		 * 计算一次估算费用（元）。
		 * 计费口径：缓存写入按"未命中"单价计（对应官方 prompt_cache_miss_tokens）；
		 * 结果 = (未命中 + 写入) × miss + 命中 × hit + 输出 × out。
		 * @param usage - tokenUsage 投影（uncachedInputTokens / cacheReadTokens / cacheWriteTokens / outputTokens）。
		 * @param model - flash | pro；默认 flash。
		 * @param now - 可注入时间（测试用）。
		 * @returns {total, hit, miss, out} 各部分费用（元）。
		 */
		function computeCost(usage, model, now) {
			model = model || DEFAULT_MODEL;
			now = now || new Date();
			let price;
			if (now.getTime() < NEW_PRICING_AT) price = FLAT_PRICES[model];
			else price = TIERED_PRICES[model][isPeakBeijing(now) ? "peak" : "off"];
			const hit = (usage.cacheReadTokens || 0) * price.hit;
			const miss = ((usage.uncachedInputTokens || 0) + (usage.cacheWriteTokens || 0)) * price.miss;
			const out = (usage.outputTokens || 0) * price.out;
			return {
				total: (hit + miss + out) / 1e6,
				hit: hit / 1e6,
				miss: miss / 1e6,
				out: out / 1e6
			};
		}

		/** 会话还没有任何计费 token 时返回 null（投影缺失或全零）。 */
		function billedTotal(usage) {
			if (typeof usage !== "object" || usage === null) return null;
			const sum = (usage.uncachedInputTokens || 0) + (usage.cacheReadTokens || 0) + (usage.cacheWriteTokens || 0) + (usage.outputTokens || 0);
			return sum > 0 ? sum : null;
		}

		/** 金额显示：≥0.01 保留两位，小额保留四位避免显示 0.00。 */
		function fmtMoney(n) {
			return n >= 0.01 ? n.toFixed(2) : n.toFixed(4);
		}

		// ------------------------------------------------------------------
		// 文案
		// ------------------------------------------------------------------

		/** 中文文案。 */
		const zh = {
			"balance": "余额 ¥{amount}",
			"balanceDetail": "余额 ¥{amount}（充值 ¥{toppedUp} / 赠送 ¥{granted}）",
			"cost": "对话消耗 ¥{amount}",
			"costDetail": "对话消耗 ¥{total}（命中 ¥{hit} / 未命中 ¥{miss} / 输出 ¥{out}）"
		};
		/** English dictionary, key-identical to the Chinese source of truth. */
		const en = {
			"balance": "Balance ¥{amount}",
			"balanceDetail": "Balance ¥{amount} (top-up ¥{toppedUp} / granted ¥{granted})",
			"cost": "Cost ¥{amount}",
			"costDetail": "Cost ¥{total} (hit ¥{hit} / miss ¥{miss} / output ¥{out})"
		};

		// ------------------------------------------------------------------
		// 组件 + 注册
		// ------------------------------------------------------------------

		/**
		 * 统计条（conversation.composer.dock）里的余额+费用条目，复用官方 stats
		 * 单元 id，替换掉原来的 token 统计条。余额来自 host 的
		 * /dsh-balance-cost/balance 路由（每 60 秒刷新），费用按 tokenUsage
		 * 投影 × 官方定价实时估算。样式对齐官方 StatsLine：12px、
		 * var(--dsw-alias-label-tertiary)、| 分隔（主题自适应变量）。
		 */
		function BalanceCostLine(props) {
			const useProjection = props.useProjection;
			const t = props.t;
			const usage = useProjection("tokenUsage");
			const [balance, setBalance] = react.useState(null);
			react.useEffect(() => {
				let cancelled = false;
				const refresh = () => {
					fetch(BALANCE_URL, { headers: { accept: "application/json" } })
						.then((response) => response.json())
						.then((data) => { if (!cancelled) setBalance(data && data.ok ? data : null); })
						.catch(() => { if (!cancelled) setBalance(null); });
				};
				refresh();
				const timer = setInterval(refresh, 60000);
				return () => { cancelled = true; clearInterval(timer); };
			}, []);

			const groups = [];
			const titleParts = [];
			if (balance !== null && balance !== undefined && typeof balance.total === "number" && Number.isFinite(balance.total)) {
				groups.push(t("balance", { amount: balance.total.toFixed(2) }));
				titleParts.push(t("balanceDetail", {
					amount: balance.total.toFixed(2),
					granted: Number.isFinite(balance.granted) ? balance.granted.toFixed(2) : "0.00",
					toppedUp: Number.isFinite(balance.toppedUp) ? balance.toppedUp.toFixed(2) : "0.00"
				}));
			}
			const billed = billedTotal(usage);
			if (billed !== null) {
				const parts = computeCost(usage);
				if (parts.total > 0) {
					groups.push(t("cost", { amount: fmtMoney(parts.total) }));
					titleParts.push(t("costDetail", {
						total: fmtMoney(parts.total),
						hit: fmtMoney(parts.hit),
						miss: fmtMoney(parts.miss),
						out: fmtMoney(parts.out)
					}));
				}
			}
			if (groups.length === 0) return null;
			const sep = react.createElement("span", {
				style: { color: "var(--dsw-alias-separator-primary)", margin: "0 10px" },
				"aria-hidden": true
			}, "|");
			return react.createElement("div", {
				title: titleParts.join("\n"),
				style: {
					textAlign: "center",
					boxSizing: "border-box",
					color: "var(--dsw-alias-label-tertiary)",
					whiteSpace: "nowrap",
					textOverflow: "ellipsis",
					overflow: "hidden",
					fontSize: 12,
					lineHeight: "20px",
					padding: "2px calc(var(--dsh-composer-side-clearance) + 16px) 0"
				}
			}, groups.map((group, i) => react.createElement(react.Fragment, { key: group },
				i > 0 && react.createElement(react.Fragment, null, sep, " "),
				react.createElement("span", null, group)
			)));
		}

		/** Required services: the slot registry and the locale seat. */
		const inject = ["slots", "locale"];

		/** Client plugin body: register dictionaries and the dock entry. */
		function apply(ctx) {
			ctx.effect(() => ctx.locale.register("balance-cost", { zh, en }), "balance-cost: dictionaries");
			ctx.slots.inject("conversation.composer.dock", () => ctx.slots.register({
				name: "conversation.composer.dock",
				id: "stats",
				order: 0,
				locale: "balance-cost"
			}, BalanceCostLine));
		}

		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map
