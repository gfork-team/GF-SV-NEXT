# 线上兼容页（Cloudflare Worker）就地修补清单

线上 `gfork.zh-tw.eu.org` 跑的还是 `gforkapi/siteproxy/worker.js` 那一版（单源、无 5xx 回退）。
本仓库的 `gateway/src/routes/compat.js` 是新实现，但**换 Worker 比换容器成本高**，
所以这里给出「保持现有 Worker 结构、只改 5 个地方」的补丁清单，改完即可消除当前的 403 空白页。

改完把 Worker 存为新版本 → 部署到 `gfork.zh-tw.eu.org` 路由即可，无需动 DNS。

---

## 1. 多源 + 5xx 也回退（最重要）

现状：`UPSTREAM_HOSTS` 只有一个镜像源站；源站 522 时 Worker 把 CF 的错误页当成正常 HTML
注入 GTM/广告，用户看到的就是「403 空白页」。

```diff
- const UPSTREAM_HOSTS = ['sgejd-hdbidb-datanodeserver.dahi.edu.eu.org'];
+ // 第一个是自建镜像源（快），第二个是官方站（慢但活着）
+ const UPSTREAM_HOSTS = [
+   'sgejd-hdbidb-datanodeserver.dahi.edu.eu.org',
+   'greasyfork.org',
+ ];
```

并把「只对 403/429 换源」改成「4xx 里的 403/429 **和** 5xx 都换源」：

```diff
- if (response.status !== 403 && response.status !== 429) break;
- lastError = new Error(`HTTP ${response.status}`);
+ // 403/429 = 被限流；5xx = 源站挂了。两种都换下一个源
+ if (response.status !== 403 && response.status !== 429 && response.status < 500) break;
+ lastError = new Error(`HTTP ${response.status}`);
```

> 注意 `Host` 头：请求官方站时 URL 的 host 就是 `Host`，**不要**再手动
> `modifiedHeaders.set('Host', …)` 成镜像源站域名 —— Rails 的 `config.hosts` 白名单会 400。
> 现在的代码是 `set('Host', 'sgejd-…')`，必须改成跟当前源站一致。

## 2. 上游 5xx 时不要注入任何东西

现状：无论上游返回什么状态码，都走 `modifyResponseBody()` 注入 GTM/广告/页脚。

```js
// 在 const contentType = ... 之前插入
if (response.status >= 500) {
  return new Response('上游暂不可用，请稍后重试或访问 greasyfork.org.cn', {
    status: 502,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
```

## 3. 每个分支都带 CORS

现状：只有 HTML 分支设了 `Access-Control-Allow-Origin: *`，3xx / 404 / 502 都没有 ——
前端一遇到错误就报「CORS 失败」，把真实原因盖住了。

```js
const CORS = { 'Access-Control-Allow-Origin': '*' };
// 3xx 分支
return new Response(null, { status: response.status, headers: { ...redirectHeaders, ...CORS } });
// 404 分支
return new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...CORS } });
// 非 HTML 分支
return new Response(response.body, { status: response.status, headers: { ...headers, ...CORS } });
```

## 4. 广告 push 改成「可见且有宽度才推」

现状：每个注入的 `<ins>` 后面紧跟一段内联 `(adsbygoogle=…).push({})`。
内联脚本随 HTML 一起解析时可以工作，但一旦容器被折叠（`display:none` / 宽度 0）
就会报 `availableWidth=0`，而且重复 push 会触发
`All ins elements in the DOM with class=adsbygoogle already have ads`。

把 `makeAdSlot()` 里的内联 push 去掉，改为在 `</head>` 注入一次统一调度器：

```js
const AD_SCHEDULER = `<script>(function(){
  var pushed=new WeakSet();
  function fill(){
    var ins=document.querySelectorAll("ins.adsbygoogle");
    for(var i=0;i<ins.length;i++){
      var el=ins[i];
      if(pushed.has(el)||el.getAttribute("data-adsbygoogle-status"))continue;
      if(!el.offsetWidth)continue;                 // 没宽度就不推，避免 availableWidth=0
      pushed.add(el);
      try{(window.adsbygoogle=window.adsbygoogle||[]).push({});}catch(e){console.warn("[gfork-ad]",e);}
    }
  }
  function schedule(){requestAnimationFrame(function(){requestAnimationFrame(fill);});}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",schedule);else schedule();
  window.addEventListener("load",schedule);
  if(typeof MutationObserver!=="undefined"&&document.body){
    new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true});
  }
})();</script>`;
```

同时确认 head 里 **只有一份** `adsbygoogle.js`（现状注入脚本里已经是 async 单例，保持不动）。

## 5. 敏感词替换别动 `<script>` 里的内容

现状：`replaceSensitiveWords()` 对整页做正则替换，会改到内联 JS 字符串与 JSON-LD，
一旦命中的词出现在变量名/字符串里，脚本直接语法错误（表现为「广告不出现、页面点不动」）。

```js
// 最小改法：先保护 script/style 段，替换完再还原
function replaceWordsSafely(html, words) {
  const slots = [];
  const masked = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, (m) => {
    slots.push(m);
    return `\u0000SLOT${slots.length - 1}\u0000`;
  });
  const replaced = replaceSensitiveWords(masked, words);
  return replaced.replace(/\u0000SLOT(\d+)\u0000/g, (_, i) => slots[Number(i)]);
}
```

---

## 验证（改完在浏览器里看）

1. `curl -s -H 'Accept-Language: zh-CN' https://gfork.zh-tw.eu.org/zh-hans | head -c 300`
   → 应是正常页面，不再是「只有 GTM iframe」的空白页；
2. 关掉镜像源站（或临时把 `UPSTREAM_HOSTS[0]` 改成不存在的域名）再刷新
   → 应在 1–2 秒内回落到官方源并正常出页，而不是 403/502；
3. DevTools → Elements：`ins.adsbygoogle` 上应出现 `data-adsbygoogle-status="done"`；
4. 站内点一个 `/zh-hant/scripts/…` 链接 → 语言前缀应保持 `zh-hant`（这条在
   `static/edgeone.json` 里也有同样的越权降级 bug，已修）。
