# dsh-balance-cost

DSH（DeepSeek Harness）插件：把对话底部的 **token 统计条替换为「余额剩余 + 对话消耗人民币」**。

效果：对话输入框下方显示 `余额 ¥14.77 | 对话消耗 ¥0.35`（字体与配色对齐官方统计条，主题自适应），鼠标悬停可看明细（消耗的命中/未命中/输出分项费用，余额的充值/赠送构成）。

## 安装

```bash
dsh plugin --profile web add dsh-balance-cost
```

（本地目录安装：`dsh plugin --profile web add <本包路径>`）

安装后**重启 `dsh web` 生效**。

## 功能

- **余额剩余**：通过 host 端注册的同源路由 `/dsh-balance-cost/balance` 查询 DeepSeek 官方账户接口 `GET /user/balance`，API Key 从 `credentials` 服务解析（`DEEPSEEK_API_KEY`），**不出进程、不进浏览器**；每 60 秒自动刷新。
- **对话消耗人民币**：按 `tokenUsage` 会话投影 × 官方定价实时估算本次对话累计花费。

## 怎么算的

- 数据源：DSH 的 `tokenUsage` 会话投影（官方 `dsh-token-meter` 提供）：`uncachedInputTokens` / `cacheReadTokens` / `cacheWriteTokens` / `outputTokens`
- 计费口径（对应官方账单）：缓存**写入**按"未命中"单价计
  `费用 = (未命中 + 写入) × miss单价 + 命中 × hit单价 + 输出 × out单价`
- 价格：官方 https://api-docs.deepseek.com/zh-cn/quick_start/pricing

| 模型 | 百万输入（命中） | 百万输入（未命中） | 百万输出 |
| --- | --- | --- | --- |
| deepseek-v4-flash（2026-08-17 前） | ¥0.02 | ¥1 | ¥2 |
| deepseek-v4-pro（2026-08-17 前） | ¥0.025 | ¥3 | ¥6 |
| deepseek-v4-flash · 高峰（9-12/14-18 北京时间） | ¥0.10 | ¥3 | ¥9 |
| deepseek-v4-flash · 空闲 | ¥0.05 | ¥1.5 | ¥4.5 |
| deepseek-v4-pro · 高峰 | ¥0.30 | ¥9 | ¥27 |
| deepseek-v4-pro · 空闲 | ¥0.15 | ¥4.5 | ¥13.5 |

- 2026-08-17 00:00（北京时间）起自动切换峰谷计价；高峰时段自动按北京时间判断
- 余额路由尊重 `DEEPSEEK_BASE_URL` 环境变量（默认 `https://api.deepseek.com`）

## 说明与限制

- **估算值**：费用仅供参考，与实际账单可能有出入（缓存写入归入未命中的口径、模型切换、四舍五入）
- **模型**：按 `deepseek-v4-flash` 计（当前部署默认模型；会话中途切换模型不追溯）；要改默认模型/价格，编辑 `lib/client.js` 顶部的 `DEFAULT_MODEL` 与价格表
- **余额**：只读展示，不在本地保存任何余额数据

## 结构

```
lib/index.js   host face：注册 /dsh-balance-cost/balance 路由（node 模块，直接 fetch DeepSeek API）
lib/client.js  client bundle：替换 stats 统计条，渲染余额 + 费用
cordis.patch.yml  插入插件行
```

## 开发者

- 从动态插件原型打包而来（cordis plugin `blnc-1`）
- 协议：MIT
