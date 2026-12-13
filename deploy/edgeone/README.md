# EdgeOne 侧配置（home.greasyfork.org.cn 与其域名收敛）

站点是 **EdgeOne 静态托管**，所以 `deploy/nginx/*.conf` 那两份只在「自建 nginx」场景用，
这里才是线上真正要落的东西。三件事，按重要性排序。

---

## 1. 统计埋点 `/api/collect`（必须做，否则统计收不到数据）

**硬结论：EdgeOne 摸不到内网。** 回源规则、重写规则、边缘函数的 `fetch` 都从腾讯公网
边缘节点发起，`192.168.100.1:8788` 是 RFC1918，路由不到。所以统计服务必须先有**公网入口**：

| 方案 | 做法 | 取舍 |
| --- | --- | --- |
| A 隧道（推荐） | R5C 上跑 Cloudflare Tunnel 或 frp，得到 `https://stats.example.com` | 数据留在家里，前端不用改 |
| B 迁 VPS | 把 `analytics/` 整套 compose 搬到公网机 | 少一个故障点，但要迁数据 |
| C 跨域直报 | 前端 `audit.endpoint` 填公网地址 | 会多一次 CORS 预检；`sendBeacon` 不能带自定义头；更容易被拦截器干掉 |

定好公网地址后：

1. 部署边缘函数 [`collect-forward.js`](collect-forward.js)，路由绑 `/api/collect`；
2. 环境变量：`STATS_URL=https://stats.example.com`、`INGEST_TOKEN=<与 analytics 的 .env 一致>`；
3. 前端保持 `audit.endpoint` 为空（同源 `/api/collect`），不用改一行代码。

实现要点（见文件注释）：**不要把 body 读成字符串**，埋点请求可能带 gzip，
边缘函数必须 `body: request.body` 流转发，否则服务端 gunzip 失败 → 400。

---

## 2. `/info` 深路径改写（任务 12 的必要条件）

静态产物里只有「预渲染过的 URL」能水合；其他深路径（任意脚本 id 的 feedback/users）
必须落到 `/info` 自己的预渲染页，并把内容路径作为 `?path=` 传进去。

EdgeOne 控制台 → 规则引擎 → 新建「重定向」规则（**不是**重写，因为要带上查询参数）：

| 顺序 | 匹配 | 动作 |
| --- | --- | --- |
| 1（优先） | `/zh-hans/info/zh-CN/scripts/407485/detail` 等**已预渲染页面** | 不匹配任何改写规则（静态文件优先） |
| 2 | `/:lang/info/:rest*`（lang ∈ zh-hans/zh-hant/en/ja） | 302 → `/:lang/info?path=/&:rest` |

- 用 302（一次性跳转），不要 301：深路径形态将来可能再调；
- 预渲染的热门脚本页由「静态文件优先」自动跳过，不会被这条规则吃掉；
- 等价的自建 nginx 配置见 [`../nginx/info-rewrite.conf`](../nginx/info-rewrite.conf)。

没有这条规则时：深路径会显示 404 页（不会白屏），但任意 id 的详情/反馈页打不开。

---

## 3. 404 与软 404

- EdgeOne 的「自定义错误页」指向 `404.html`（构建产物里有，来自 `static/404.html`）；
- 该页已带 `<meta name="robots" content="noindex, follow">`，并且不进 sitemap；
- 「内容不存在 → meta 跳 404 页」这条链路天然是软 404（状态码 200）。想更进一步只能
  让边缘对已知无效路径直接回真 404 —— 静态托管拿不到「远端是否存在」的判定，做不到；
  退而求其次就是现在这样：404 页 `noindex` + 跳转目标也是 `noindex` 页。

---

## 4. 语言/尾斜杠 3xx 是**例外**，不要改成 meta

`static/edgeone.json` 里 23 条 3xx 全是语言与尾斜杠规范化。两个理由保持原样：

1. 规范化必须是 3xx 才能传递权重，改成 meta 会变成软跳转；
2. `/vite/assets/*` → `/img/*.svg` 是**子资源**跳转（`<img src>` / CSS 引用），
   meta refresh 只对 HTML 文档生效，改成 meta 直接失效。

「全站跳转都用 meta+JS」这条口径只约束**业务跳转**（`/l`、`/s`、`/search`、根 `/`），
这一点已写进 README 的 URL 形态章节。
