# 冗余代码清理与功能可用性审计（任务 9）

审计范围：`src/`、`src/lib/config/config.json`、`static/edgeone.json`、`scripts/`。
方法：静态引用扫描（import / 字符串 key / 配置字段消费点）+ `svelte-check` + 构建 + 浏览器冒烟。

结论：删除了 14 个无引用文件和约 10 个死导出；剩余不可用功能集中在
「依赖未部署的外部服务」和「只实现了单一分支的配置项」两类，详见下表。

## 一、已清理（冗余代码）

| 对象                                                                                                         | 处理     | 原因                                                                                                        |
| ------------------------------------------------------------------------------------------------------------ | -------- | ----------------------------------------------------------------------------------------------------------- |
| `src/routes/[lang]/(pages)/**/+page.server.ts`（10 个）                                                      | 删除     | 全部只是 `export const load = seoPageServerLoad()`，返回 `{}`；页面语言来自 layout data，没有服务端数据需求 |
| `src/lib/utils/seo.ts`                                                                                       | 删除     | 只服务上面 10 个空 load                                                                                     |
| `src/lib/components/SegmentedButton.svelte`                                                                  | 删除     | 全仓库 0 引用                                                                                               |
| `src/lib/dynamic/index.ts`                                                                                   | 删除     | 统一导出 barrel，0 引用；各区块之间直接 import                                                              |
| `src/lib/config.ts`                                                                                          | 删除     | 只是 `src/config/index.ts` 的再导出；配置已收进 `src/lib/config`，`$config` 直达                            |
| `escapeHtml` / `formatDateTime` / `debounce`（`src/lib/utils/index.ts`）                                     | 删除导出 | 0 引用                                                                                                      |
| `formatDate` / `parseScriptIdFromUrl`（`src/lib/format.ts`）                                                 | 删除导出 | 0 引用                                                                                                      |
| `getLangFromPath`（`src/lib/i18n/index.ts`）                                                                 | 删除导出 | 0 引用（语言来自 layout / `document.documentElement.lang`）                                                 |
| `isConsentLoaded`（`src/lib/ad-state.svelte.ts`）                                                            | 删除导出 | 0 引用                                                                                                      |
| `staticUrl()`（`src/lib/config/index.ts`）                                                                   | 删除导出 | 0 引用                                                                                                      |
| `NEW_TAB_KEY` / `isDownloadTarget` / `openNewTab` 的 export                                                  | 收为内部 | 只在本模块用；对外只保留 `navigate` / `initNavigation` / 开关读写                                           |
| i18n `lookup.title`、`lookup.description`、`meta.search_title`、`meta.search_desc`                           | 删除     | 页面标题已统一走 `meta.*`；`/search` 已下线                                                                 |
| `config.json` 的 `audit.corsOrigin`                                                                          | 删除     | 旧审计方案残留；新统计用 `analytics/` 的 `ALLOWED_ORIGINS`                                                  |
| `config.json` 的 `download.ipTimeout` / `cacheTimeout` / `autoFallbackMs` / `showProgressOnly` / `debugMode` | 删除     | 0 消费点（超时实际读 `dynamic.ts` 的 `timeout.ip`）                                                         |
| `config.json` 的 `greasyforkRegion`、`footer.copyrightYears`                                                 | 删除     | 0 消费点（版权年份由 i18n + 当前年份生成）                                                                  |
| `siteConfig.dynamic`（`dynamicConfig` 别名）、`siteConfig.cdn.buildBasePath`                                 | 删除     | 0 消费点                                                                                                    |

清理后：`svelte-check` 0 错误 0 警告，构建通过；i18n 从 345 条降到 **341 条/语言**。

## 二、无法使用 / 不正常的功能

| 功能                         | 现状                                           | 涉及配置                                                                | 原因                                                                    | 建议                                                          |
| ---------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| 首页「镜像状态」胶囊         | 永不显示（`enabled:false`），组件直接返回空    | `mirrorStatus.enabled`、`dynamic.endpoints.mirror`、`refresh.mirrorSec` | 探针 `/ping` 需要 Cloudflare Worker 侧实现，本仓库没有这段服务          | 要么补 `/ping` Worker，要么删掉区块（当前保留为可开关的占位） |
| 旧版审计上报                 | 已下线                                         | `audit.endpoint`（旧）                                                  | 原 `http://localhost:3001/api/audit` 从未实现；现由 `analytics/` 取代   | 已替换为内置统计（任务 8）                                    |
| `lookupSignature.mode`       | 只有 `sha256Timestamp` 生效                    | `lookupSignature.mode`                                                  | `signSuffix()` 永远走 sha256 时间戳；`none` / `saltedSha256` 未实现     | 要么实现，要么把类型收窄成单一值                              |
| `cdn.enabled` / `cdn.static` | 只能在构建期改                                 | 环境变量 `VITE_CDN_ENABLED` / `VITE_CDN_STATIC`                         | 由 `src/lib/cdn-toggle.ts` 在构建时读取；`config.json` 里没有这两个字段 | 运行期要切换就必须改成运行时配置（当前静态站做不到）          |
| 站内 `/search`               | 301 → `/lookup`，HTML 只是跳转存根             | —                                                                       | 功能已下线；相关 SEO 词条已清理                                         | 无                                                            |
| `/s`、`/l` 中间页广告        | 可用，但受 `adsense.allowOnRedirectPages` 控制 | `redirects.*`、`adsense.allowOnRedirectPages`                           | 正常功能，仅提示：关掉广告后中间页仍会倒计时跳转                        | 无                                                            |

## 三、后续无法配置（只能改代码 / 重新构建）

1. **动态区块策略**：`src/lib/config/dynamic.ts` 里的超时、重试间隔、TTL、占位行数、
   去抖、下载等待等全部是构建期常量；改完必须重新构建。
2. **lookup 节点签名**：见上表；改签名算法要动 `core/request.ts`。
3. **CDN / 静态资源前缀**：`VITE_CDN_ENABLED`、`VITE_CDN_STATIC`、`VITE_BUILD_BASE_PATH`
   都是构建期环境变量，部署后不能通过后台改。
4. **广告位单元**：`adsense.slots` 改完要重新构建（槽位 id 打进 HTML）。
5. **语言列表**：`src/lib/i18n/types.ts` 的 `supportedLangs` 决定预渲染入口，
   新增语言必须改代码 + 补四份词条（不是配置项）。
6. **镜像状态探活地址**：`dynamic.endpoints.mirror` 是常量，不是可配置端点。

## 四、验证方式

```bash
npm run check   # svelte-check：0 errors / 0 warnings
npm run lint    # eslint + prettier
npm run build   # 预渲染全部页面（含 4 语言 × 11 页 + sitemap/robots）
```

浏览器冒烟：`/zh-hans`、`/en/lookup`、`/ja/applist` 正常渲染；站内跳转、调试菜单、
区域提示弹窗、统计上报（见 `analytics/`）均按预期工作。
