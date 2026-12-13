# 广告 push 实现审计与修复（任务 3）

站点：`home.greasyfork.org.cn` / `greasyfork.org.cn`（同一个站，两种域名）
账号：`ca-pub-3758644447684310`；槽位 `fluid 1394739154` / `auto 4095096984` /
`autorelaxed 3934604756` / `horizontal 1008349318` / `sidebar 4497590737`。

> 说明：`grasyfork.org.cn`（少一个 `e`）在公共 DNS 上是 **NXDOMAIN**，
> 判定为笔误，实际审计对象取 `greasyfork.org.cn` → `home.greasyfork.org.cn`。

---

## 一、实测证据（Chrome，`/zh-hans`，加载 9 秒后采样）

> **取证方式更正（2026-12-13 复测）**：浏览器的自动化抓取跑在 **isolated world**，
> 那里的 `window` 与页面主世界不是同一个对象 —— 所以在隔离世界里读到的
> `window.adsbygoogle` 永远是 `undefined`，**不能**作为「没进队列」的证据。
> 可靠的是两类信号：① DOM 属性（`data-gf-*`、`.ad--collapsed`、`ins` 高度）；
> ② 页面主世界里执行的结果（下文「验收清单」用注入脚本/`page.evaluate(code, null, false)` 取）。
> 下表里第一行的 `adsbygoogle === undefined` 属于前者，已作废；其余各行仍成立。
> 真正证实「一次都没 push」的是：**零 pagead2 请求** + 全部 `ins` 高度 0 + 全 `.ad--collapsed`。

| 观测点 | 实测值 | 含义 |
| --- | --- | --- |
| `document.querySelectorAll('ins.adsbygoogle').length` | 4 | 结构在，4 个槽位都渲染了 |
| 每个 `ins` 的 `data-gf-requested` | `"1"` | 「已请求」标记都打上了 |
| 每个 `ins` 的 `data-gf-consent` | `"granted"` | 同意状态是已同意 |
| 每个 `ins` 的 `data-gf-blocked` | `"1"` | 被判定为「有拦截器」 |
| `typeof window.adsbygoogle` | `"undefined"` | **一次都没进过队列** |
| `typeof window.googlefc` | `"undefined"` | 非个性化通道也没建起来 |
| `ins.offsetHeight` | `0`，父级 `.ad` 带 `ad--collapsed` | 全部塌缩，收益为 0 |
| head 里 `adsbygoogle.js` 的 `<script>` | **2 份，URL 完全相同** | 重复注入 |
| Network 面板 `pagead2` 请求 | 0 条 | 脚本标签在，但没真正加载 |
| 控制台唯一报错 | `/api/collect` 404 | 统计服务未部署（与广告无关） |

结论：**广告不是「没填满」，而是「从来没被请求过」**。没有 adsbygoogle 报错，
是因为 SDK 根本没跑起来 —— 这也解释了为什么以前按 Google 的报错文案去查一直查不到。

## 二、根因（4 条，都能在代码里指出行）

### 1. `requestAd()` 先把槽位「用掉」，再判断能不能投

修复前 `src/lib/ad-state.svelte.ts`：

```ts
export function requestAd(ins: Element) {
  if (ins.getAttribute('data-gf-requested') === '1') return;
  ins.setAttribute('data-gf-requested', '1');     // ← 先打标记（幂等）
  if (consentGranted === true) { /* push */ return; }
  if (consentGranted === false) pushViaGoogleFc(ins);
  // consentGranted === null → 什么都不做，但标记已经打上了
}
```

组件在 `mayRequest`（= `canRenderAds()`，要求 `consentGranted !== null`）为真时才会调它，
可 `consentGranted` 的初始化在 `[lang]/+layout.svelte` 的组件初始化阶段，
而 Ad 组件的 `$effect` 可能在更早一轮跑到 —— 实测留下的状态正是
`requested=1 + consent=granted + adsbygoogle undefined`：标记打了、队列没进、之后再无机会。

### 2. 把「SDK 加载失败」判成「用户装了拦截器」，而且不可逆

```svelte
<script async src="{adsenseScript}?client={adsenseClient}"
        crossorigin="anonymous" onerror={() => markSdkBlocked()}></script>
```

`onerror` 一次 → `blocked = true` 会话级永久生效 → `canRenderAds()` 恒 false →
所有槽位塌缩。而 async 脚本的 `onerror` 在弱网、CSP、代理劫持下都可能误触发。

### 3. 同一文档注入两份 `adsbygoogle.js`

`<svelte:head>` 里的声明式 `<script>` 在**预渲染 HTML** 与**客户端水合**两条路径上各插一份
（实测 DOM 里 2 个同 URL 的 script 标签）。真加载起来会触发 Google 的
`All ins elements in the DOM with class=adsbygoogle already have ads`。

### 4. `{@html}` 注入的内联脚本在 SPA 导航时不执行

`{@html scriptTag(GOOGLEFC_INIT)}` 走 `innerHTML`：首屏（预渲染 HTML 解析）会执行，
站内跳转后不会。于是 `googlefc:true`（非个性化通道开关）时有时无 —— 拒绝同意的用户
在站内跳转后永远拿不到广告。

## 三、修复（已落地）

### `src/lib/ad-state.svelte.ts` 重写为状态机

- `consent: null | true | false`（未表态 / 个性化 / 非个性化）
- `sdk: idle → loading → ready | failed`（`SDK_TIMEOUT = 8s` 才算失败，迟到仍可 ready）
- **挂起重放**：条件不满足的槽位进 `pendingSlots`，`initAdState()`、`setConsent()`、
  SDK `load` 三处都会 `flushPending()` 重放；幂等键改成 `WeakSet<Element>`（元素销毁自动回收）
- **单例注入**：`ensureAdSdk()` 用 `createElement + appendChild`，带 `data-gf-adsense` 标记，
  全站只可能有一份；`googlefc:true` 也在这里 push 一次，不再依赖内联脚本

### `Ad.svelte`

- 新增 `hasWidth`（`getBoundingClientRect().width > 0`，否则 `ResizeObserver` 等首帧）——
  避免 `availableWidth=0`
- push 条件收敛为「可见 + 有宽度 + SDK ready + 同意已表态」
- 预留高度规则：`sdkFailed` → 塌缩；`ready && !data-ad-status` → 保留；`unfilled/collapsed` → 塌缩
- `data-ad-state` 增加 `no-consent` / `sdk-failed` 两个可观测值，排障不用再猜

### `[lang]/+layout.svelte`

- 删除 `<svelte:head>` 里的 `<script async src=adsbygoogle.js>` 与 `{@html GOOGLEFC_INIT}`
- 改为 `onMount` 里 `ensureAdSdk(adsenseScriptUrl(), publisherId)`（保留 dns-prefetch / preconnect）

## 四、验收清单（DevTools 里逐条看）

1. **Network**：`adsbygoogle.js` 只有 1 条，状态 200；
2. **Console**：`window.adsbygoogle` 是数组或对象；`window.adsbygoogle.length` 随槽位增加；
3. **Elements**：`ins.adsbygoogle` 上出现 `data-adsbygoogle-status="done"`，
   随后出现 `data-ad-status="filled"`；
4. **DOM**：`ins` 内出现 `<iframe>`（说明广告真的渲染了）；
5. **Layout**：`.ad--collapsed` 只在 `unfilled` / SDK 失败时出现，不再「一上线就全塌」；
6. **SPA**：站内点击跳到 `/lookup`，再回首页，`adsbygoogle` 不应被重置、不应出现第二条 script。

### 常见报错 → 对应改法

| 报错 | 含义 | 改法 |
| --- | --- | --- |
| `All ins elements in the DOM with class=adsbygoogle already have ads` | 同一 ins 被 push 两次 / SDK 两份 | 幂等 `WeakSet` + 单例注入（本次修复） |
| `No slot size for availableWidth=0` | 容器宽度 0（flex 收缩 / display:none） | push 前等 `offsetWidth > 0`（本次修复） |
| `adsbygoogle.push() error: Only one 'enable_page_level_ads' allowed per page` | 用了自动广告 + 手动广告混投 | 不要调用 `enable_page_level_ads`，只用固定槽位 |
| `TagError: adsbygoogle.push() error: ...`（CSP） | 页面 CSP 拦了 pagead2 | 放行 `pagead2.googlesyndication.com`、`googleads.g.doubleclick.net` |

## 五、明确不要做的

- 不要在每个 `<ins>` 后面跟一段内联 `push({})`（现在的兼容页就是这样，见
  `gateway/src/routes/compat.js`，那边已改成「可见且有宽度才 push」的统一调度器）；
- 不要在 `<svelte:head>` 里写 `<script src=adsbygoogle>`（SSR + 水合会插两份）；
- 不要用 `enable_page_level_ads` 混投；
- 不要用 `document.write` 注入广告；
- 不要用「隐藏容器」骗曝光（会拿到 0 viewability 曝光，反而拉低账户质量）。
