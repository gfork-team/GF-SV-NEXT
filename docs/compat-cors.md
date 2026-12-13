# 兼容页（GFork TW 与 @）后端修复与跨域约定（任务 2）

对象：

- **GFork TW** = `https://gfork.zh-tw.eu.org`（整站镜像，原 `siteproxy/worker.js` 的边缘函数）；
- **@** = 同一份镜像代码的第二个接入点（另一个 Host / 端口，见下文 `COMPAT_HOSTS` 与 8891 端口）。

两者跑的是同一份 `gateway/` 镜像，只是 `MODE` / `COMPAT_HOSTS` 不同。

---

## 一、故障现象与真正的根因

| 现象 | 实测 |
| --- | --- |
| 兼容页整站 403 / 空白 | `https://gfork.zh-tw.eu.org/zh-hans` → `403` + 一页只有 GTM iframe 的 HTML |
| 详情接口全部 502 | `/gfinfo/.../detail.json` → `{"error":"upstream_unavailable"}` |
| 上游源站 | `sgejd-hdbidb-datanodeserver.dahi.edu.eu.org` → **522**（Cloudflare：源站不可达） |

**根因不是跨域，是上游源站整站挂了。** 原 worker 只配了这一个源站，
于是「源站 522 → worker 把 522 的错误页当成正常 HTML 注入 GTM/广告 → 用户看到 403 空白页」。

对照实验（同一天）：

```
Web-static-origin…/zh-CN            → 404（新一代 SPA，路径全 404）
api.greasyfork.org/zh-CN/scripts    → 200（官方 API 正常）
greasyfork.org/zh-CN/scripts        → 200（官方站本身正常）
gf-api-rawww.dahi.edu.eu.org        → 406（只接受 JSON）
```

也就是说：**官方站在线，自建镜像源站离线**。修复方向因此是「多源 + 自动回退」，
而不是去调 CORS。

## 二、修复（已上线 R5C）

### 1. 多源顺序回退 + 健康冷却（`gateway/src/upstream.js`）

- 上游列表可配：`INFO_HOSTS` / `COMPAT_UPSTREAMS`（默认
  `sgejd-hdbidb-datanodeserver…,greasyfork.org`）；
- `403 / 429 / 5xx / 网络错误` 都算「换下一个源」；
- 失败的 host 进冷却表（`HOST_COOLDOWN_MS=120000`）——**冷却只是排到队尾，不删除**，
  到期自动重试。这一条是「死源拖慢首屏」的解药：不再每个请求都白等一次超时。

实测（R5C）：兼容页 200 且标题已改写为
`程式頁 | … | GFork - 加速訪問與腳本下載`，`/gfinfo` 返回真实
`{"title":"GitHub汉化插件", "install": "...user.js", "c1": "PGgyPkdpdEhI…"}`。

### 2. Host 头（这决定了「回源能不能过」）

GreasyFork 上游是 Rails，生产环境有 Host 白名单：

```ruby
config.hosts = %w[greasyfork.org update.greasyfork.org api.greasyfork.org ...]
```

见 `docs/ruby-firewall.md` 3.1。所以：

- 用 `fetch()` 回源时，**URL 的 host 就是 Host 头**，不要再手动 `headers.set('host', …)`
  （Node 的 undici 会直接拒绝覆盖 Host）；
- 早期 worker 里 `modifiedHeaders.set('Host', 'sgejd-…')` 在 Cloudflare 上能生效，
  在 Node 上必须换成「请求目标本身就是那个域名」。

### 3. 跨域矩阵（每条路径都覆盖到）

| 场景 | 响应头 |
| --- | --- |
| `OPTIONS` 预检 | `204` + `ACAM: GET,POST,HEAD,OPTIONS` + `ACAH: *` + `Max-Age: 600` |
| 正常页面 / JSON | `Access-Control-Allow-Origin: *`（可配白名单，白名单模式回显 Origin + `Vary`） |
| 3xx（改写后的 Location） | 同样带 `ACAO`，否则浏览器会把重定向当跨域失败 |
| 404 / 502 | **也带** `ACAO` —— 原实现只给 200 加，前端一旦遇到错误就变成「CORS 错误」，掩盖真实原因 |
| 二进制（css/js/图片/user.js） | 流式直出 + `ACAO`，并剔除 `content-encoding` / `content-length`（由本层重算） |

实现：`gateway/src/http.js` 的 `corsHeaders()` / `send()`，以及
`gateway/src/routes/compat.js` 里 3xx / 404 / 非 HTML / HTML 四个分支各自写头。

### 4. Cookie 与 CSRF（原实现最危险的地方）

`COMPAT_KEEP_PATHS`（默认 `/users`、`/import`、`/new`、`/feedback`、`/discussions`、
`/reports`、`/admin`、`/derivatives`、`/delete`、`/script_versions`、`/update`、`/versions`）：

- **命中**：保留 `Cookie`，并把 `Origin` / `Referer` 改写成 `https://greasyfork.org`，
  响应 `Cache-Control: max-age=0, private, must-revalidate`；
- **未命中**：丢掉 `Cookie` 与 `Set-Cookie`，响应可缓存 1 小时。
  非这样不可 —— 否则 CDN 会把「某个用户的登录态页面」缓存下来发给所有人。

## 三、「@」（greasyfork.org.cn）这个后端怎么配

**先给结论（已与设计确认）：`@` 不做兼容页反代，只做 308 跳转。**

| 维度 | 判断 |
| --- | --- |
| SEO | 主域与其静态前端同属一个注册域，权重留在自家体系；两边都做整站反代会互相竞争，镜像内容还会被归并到 `greasyfork.org` |
| 风险 | 整站反代 + 广告注入 + 链接改写（尤其碰登录页/Cookie）容易被判仿冒；风险应当隔离在 `eu.org` 这类一次性域名上 |
| 维护 | 只跳转几乎零成本；两边都反代就要同时维护两套重写规则与广告位 |

配置见 [`deploy/edgeone/greasyfork.org.cn.json`](../deploy/edgeone/greasyfork.org.cn.json)：
308 且**保留路径与查询串**（当前线上是 308 → `/zh-hant` 根路径，深链接全被压到首页，
等于浪费已有收录），`Cache-Control: max-age=3600` 便于将来调整目标。

所以 `COMPAT_HOSTS` 只需要 `gfork.zh-tw.eu.org`，不要把 org.cn 加进去。

同一份镜像，两种挂法，任选：

```yaml
# 方式 A：同一容器按 Host 分流（MODE=all，前面挂两个域名）
COMPAT_HOSTS: gfork.zh-tw.eu.org,gfork-at.example.org

# 方式 B：独立容器只做兼容页（推荐，端口隔离最省心）
services:
  gfork-compat:
    image: gfork-gateway:local
    environment:
      MODE: compat
      COMPAT_HOSTS: gfork.zh-tw.eu.org
    ports: ["192.168.100.1:8891:8890"]
```

R5C 上现在用的是方式 B：`8890` = API，`8891` = 兼容页。
把 `gfork.dahi.icu` / 第二个域名解析到同一入口、再用 nginx 按 `server_name` 反代到 8891 即可。

## 四、验证命令

```bash
# 1) 兼容页（必须带中文 Accept-Language，否则按设计返回 "OK"）
curl -s -H 'Accept-Language: zh-CN,zh;q=0.9' http://192.168.100.1:8891/zh-hans | head -c 200

# 2) 详情接口
curl -s http://192.168.100.1:8890/gfinfo/zh-CN/scripts/407485/detail.json | head -c 200

# 3) 预检
curl -s -i -X OPTIONS http://192.168.100.1:8890/gftls | head -8

# 4) 源站健康（冷却表）
curl -s http://192.168.100.1:8890/gw/stats | grep -A3 upstreams
```
