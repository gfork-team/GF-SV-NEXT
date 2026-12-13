# GFork 网关（`gateway/`）

把原先散在 5 个边缘函数里的接口收成一个**零依赖 Node 服务**，跑在 R5C（软路由）或任意 VPS 上，
前端用「网关 → 边缘节点」的智能路由兜底。

```
/gftls/{ss}            搜索（原 search-worker.js）
/gfinfo/…              详情 / 反馈 / 讨论 / 作者（原 info-worker.js）
/gfapi/*               通用透传 + 文本改写（原 gfapi.js）
/gfdown/*              脚本本体 / 更新检查 + @connect 改写（原 gfdown.js）
/healthz               探活（前端判断「这个网关在不在家」）
/gw/stats              缓存命中率、源站冷却、计数器
其余路径                兼容页整站镜像（原 siteproxy/worker.js）
```

## 目录

```
gateway/
├── src/
│   ├── server.js          路由 + 计数器 + 优雅退出
│   ├── config.js          全部配置（环境变量），无硬编码
│   ├── cache.js           LRU + TTL + single-flight（同一 key 只打一次上游）
│   ├── upstream.js        超时 / 重试 / 多源回退 / 源站健康冷却
│   ├── html.js            片段提取 + 敏感词替换（从旧 worker 1:1 搬）
│   ├── http.js            CORS / 请求体 / 响应 / gzip
│   ├── log.js             JSON 行日志
│   ├── words.json         敏感词表（由 scripts/extract-words.mjs 从旧 worker 生成）
│   └── routes/            search / info / proxy / compat
├── scripts/extract-words.mjs
├── test/smoke.mjs         起真进程跑一遍路由与 SS 校验
├── Dockerfile             只用 node:22-alpine + COPY（R5C 打不通 Docker Hub 也能构建）
└── docker-compose.yml     8890 = API，8891 = 兼容页
```

## 部署

```bash
# R5C（iStoreOS / aarch64）
scp -r gateway root@192.168.100.1:/opt/gfork/
ssh root@192.168.100.1 'cd /opt/gfork/gateway && docker compose up -d --build'

# VPS（同一份镜像，改成 MODE=api + 自己的域名证书即可）
MODE=api PORT=8890 docker compose up -d --build
```

前端在 `src/lib/config/config.json → apiGateways` 里配置网关顺序：

```jsonc
"roles": {
  "lookup": [
    { "id": "GW-VPS", "base": "https://gw.example.com", "method": "POST" },
    { "id": "GW-R5C", "base": "http://192.168.100.1:8890", "method": "POST" }
  ]
}
```

- `http://` 的网关在 `https` 页面里会被自动跳过（浏览器拦截混合内容，列出来只会白超时）；
- 失败的网关进 `sessionStorage` 冷却（`demoteMs`），只降序不踢出；
- 全部网关都挂了才走原有边缘节点 —— 即「网关优先、边缘兜底」。

## 关键环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `MODE` | `all` | `api` / `compat` / `all` |
| `SITE_HOST` | `greasyfork.org` | `/gfapi` `/gfdown` 的上游 |
| `INFO_HOSTS` | `sgejd-…,greasyfork.org` | `/gfinfo` 多源（逗号分隔，按顺序回退） |
| `SEARCH_UPSTREAMS` | `api.greasyfork.org/zh-CN/scripts.json,…` | `/gftls` 多源 |
| `COMPAT_UPSTREAMS` | 同 `INFO_HOSTS` | 兼容页上游 |
| `HOST_COOLDOWN_MS` | `120000` | 源站失败后的冷却时间 |
| `TTL_SEARCH` / `TTL_INFO` / `TTL_API` / `TTL_DOWN` | 600 / 3600 / 36000 / 360000 | 各接口缓存秒数 |
| `CACHE_MAX_BYTES` | 32MB | 内存缓存上限（R5C 只有 4G） |
| `ENABLE_SS_CHECK` | `true` | `ss = sha256(秒级时间戳前8位)[0:9]`，允许 ±1 秒 |
| `ALLOW_ORIGINS` | `*` | CORS 白名单，`*` 表示全开 |

## 自测

```bash
cd gateway && npm run smoke
# 6/6 passed：启动、healthz、SS 拒绝、SS 通过、stats 计数、未知路由 404
```

## 与旧边缘函数的差异（有意为之）

1. **不设 `Host` 头**：Node 的 `fetch` 禁止覆盖，而原实现里 Host 恒等于 URL host，本来就不需要。
2. **每跳都有超时**：`AbortSignal.timeout()`，边缘版靠平台限制。
3. **5xx 也换源**：旧版只换 403/429，导致「源站 522」时整条链全挂（见 `docs/compat-cors.md`）。
4. **并发去重 + LRU**：同一 key 的并发请求只打一次上游；旧版每个请求都打。
5. **兼容页广告调度**：`ins` 有宽度且可见才 push，不再是「每个 ins 后面跟一段内联 push」。
