# 项目结构规范（任务 10）

目标：对齐 SvelteKit 官方推荐布局，把「配置 / 组件 / 服务端代码 / 文档」放回各自的位置，
同时不引入大范围 import 改动（别名保持不变）。

## 一、顶层

```
src/            应用代码（routes + lib）
gateway/        ★ 自建 API 网关（零依赖 Node，R5C / VPS 同一镜像）
analytics/      内置统计服务（独立 Docker；deploy/ 放 R5C 编排）
deploy/         域名收敛与边缘配置（redirects/ 下是 nginx / CF / EdgeOne 三份等价实现）
docs/           结构规范与审计报告
static/         静态资源与托管规则
scripts/        构建/开发辅助脚本（含 r5c.ps1 远程执行封装）
copy-deck/      文案导出与回填（外部模型改写用）
build/          构建输出（gitignore）
```

| 顶层目录 | 归属 | 什么时候改 |
| --- | --- | --- |
| `src/` | 静态站（唯一会被构建的部分） | 页面、组件、配置、i18n |
| `gateway/` | 运行时服务（Docker） | 接口契约、上游回退、缓存策略 |
| `analytics/` | 运行时服务（Docker） | 采集字段、后台报表、保留策略 |
| `deploy/` | 部署配置 | 域名收敛、边缘重定向 |
| `docs/` | 文档 | 任何结构/契约变更必须同步 |

## 二、`src/`

### routes/

- 页面路由全部 `prerender`；**没有服务端数据需求就不要建 `+page.server.ts`**
  （本轮删掉了 10 个只 `return {}` 的空 load）。
- 页面语言/广告开关来自 `[lang]/+layout.server.ts`，页面里 `data.lang` 即可。
- hash 页面（`/lookup`、`/download`、`/info`）只在浏览器取数，不进服务端 load。

### lib/

| 目录/文件                  | 约定                                                                    |
| -------------------------- | ----------------------------------------------------------------------- |
| `lib/config/`              | 唯一配置入口，别名 `$config`；`config.json` 是数据，`dynamic.ts` 是策略 |
| `lib/components/ui/`       | 无业务语义的原子组件（Icon / Chip / Snackbar / StatBar）                |
| `lib/components/layout/`   | 页面骨架（Nav / Footer / CookieConsent）                                |
| `lib/components/features/` | 业务组件（SearchBar / ScriptCard / Ad / 各类弹窗与浮层）                |
| `lib/dynamic/`             | 动态内容模块（core 请求/状态机 + blocks 区块）                          |
| `lib/server/`              | **仅服务端**代码；SvelteKit 会阻止它被客户端 import                     |
| `lib/i18n/`                | 四语言词条；key 四份必须同步                                            |
| `lib/*.svelte.ts`          | 模块级 rune 状态（theme / navigation / ui-state / ad-state）            |
| `lib/utils/`               | 通用小工具（scriptTag 等）                                              |

本轮新增（16 项改造）：

| 文件 | 职责 |
| --- | --- |
| `lib/hot-scripts.ts` | 热门脚本的**构建期**抓取（`prerender` 时取一次详情，写进静态 HTML） |
| `lib/components/features/KeywordLinks.svelte` | 关键词外链云（中转页与 404 共用，链接指向 Bing 搜索） |
| `lib/ad-state.svelte.ts` | 广告状态机（consent/sdk/pending 队列重放）；SDK 单例注入也在这里 |
| `lib/dynamic/core/request.ts` | 智能路由：网关 → 边缘节点，带 sessionStorage 健康冷却 |

组件一律通过 `$components/<层>/<Name>.svelte` 引入；不要写相对路径跨目录。

### 别名（`svelte.config.js`）

| 别名          | 指向                 |
| ------------- | -------------------- |
| `$lib`        | `src/lib`            |
| `$components` | `src/lib/components` |
| `$config`     | `src/lib/config`     |
| `$i18n`       | `src/lib/i18n`       |
| `$utils`      | `src/lib/utils`      |

## 三、新增内容时的检查单

1. 新页面 → `src/routes/[lang]/(pages)/<name>/+page.svelte`，在 `ROUTE_META` 补标题/描述/关键词，
   在 `svelte.config.js` 的 `pages` 列表加路径（否则不会预渲染）。
2. 新词条 → 四个语言 JSON 同时加；跑 copy-deck 流程时同步导出。
3. 新可调参数 → 放 `lib/config/config.json`（数据）或 `dynamic.ts`（策略），不要写死在组件里。
4. 新服务端逻辑（密钥、上游请求）→ `src/lib/server/`，客户端代码不要 import 它。
5. 新组件 → 按 ui / layout / features 归位，用 `$components` 别名引入。

## 四、本轮结构变更记录

- `src/config/` → `src/lib/config/`；删除 `src/lib/config.ts` 再导出文件，统一用 `$config`。
- `src/lib/components/*.svelte` → `ui/`、`layout/`、`features/` 三层。
- 删除空 `+page.server.ts` ×10 与 `src/lib/utils/seo.ts`。
- 新增 `analytics/`、`docs/`、`src/lib/server/` 约定目录。
- 详见 [`docs/feature-audit.md`](feature-audit.md)。
