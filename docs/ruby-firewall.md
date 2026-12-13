# GreasyFork 官方站「防火墙」逐条拆解（任务 9）

分析对象：`greasyfork-org/greasyfork`（Ruby on Rails，`master` 分支）。
取证方式：直接读仓库源码（GitHub raw / API），不是猜测。

> 结论先行：GreasyFork **没有 WAF（没有 Cloudflare 规则集、没有自研 WAF）**。
> 它的「墙」是四层很朴素但很有效的东西：
> 1. `Rack::Attack` 的限流与 Fail2Ban 封禁（`config/initializers/rack_attack.rb`）；
> 2. 数据中心 IP 识别（`lib/data_centre_ips.rb`）——按 IP 段 + ASN 判定「机房 IP」；
> 3. Rails 自身的 Host 白名单（`config.hosts`）与参数编码校验（`request_cleaner.rb`）；
> 4. 内容层：脚本/评论敏感词、恶意代码检查（另一条线，本文不展开）。

---

## 一、`Rack::Attack`：限流与封禁（只在 production 生效）

`config/initializers/rack_attack.rb` 里所有规则都包在 `if Rails.env.production?` 中，
且大部分包在 `if Rails.application.config.ip_address_tracking` 里
（`config/application.rb` 里 `config.ip_address_tracking = true`，即生产环境全开）。

| 规则名 | 限流对象 | 阈值 | 窗口 | 触发条件 |
| --- | --- | --- | --- | --- |
| `limit registrations per ip` | IP | 3 次 | 1 小时 | `POST /{locale}/users`（注册） |
| `limit registrations per email domain` | IP | 3 次 | 1 小时 | 注册 + 邮箱后缀是 `163.com` |
| `limit logins attempts per email` | 邮箱 | 10 次 | 10 分钟 | `POST /{locale}/users/sign_in` |
| `limit logins attempts per ip` | IP | 10 次 | 1 小时 | 同上 |
| `super-installers` | IP | 3 次 | 60 秒 | 任意 POST，URL 里含 `install-ping` |
| `super-feedbackers` | IP | 5 次 | 10 秒 | 路径以 `/feedback` 或 `/stats` 结尾 |
| `super-discussionners` | IP | 5 次 | 10 秒 | `path == '/en/discussions'`（写死英文路径，历史遗留） |

### 1.1 会「连坐」的两个封禁

```ruby
# 扫描器特征：查询串里出现这些串，3 次 / 10 分钟就封 5 分钟
PENTESTER_QUERY_STRINGS = ['/etc/passwd', 'bxss.me', 'gethostbyname'].freeze
Rack::Attack.blocklist('fail2ban pentesters') do |req|
  Rack::Attack::Fail2Ban.filter("pentesters-#{req.ip}", maxretry: 3, findtime: 10.minutes, bantime: 5.minutes) do
    qs = CGI.unescape(req.query_string)
    PENTESTER_QUERY_STRINGS.any? { |pentester_qs| qs.include?(pentester_qs) }
  end
end
```

```ruby
# 「罚球区」：一旦越过上面两个高频限流，下一次请求直接封 1 分钟
THROTTLE_BANNER_THROTTLE_NAMES = %w[super-discussionners super-feedbackers].freeze
Rack::Attack.blocklist('throttle-banner') do |req|
  Rack::Attack::Fail2Ban.filter("throttled/#{req.ip}", maxretry: 0, findtime: 1.second, bantime: 1.minute) do
    THROTTLE_BANNER_THROTTLE_NAMES.any? { |name| Rack::Attack.throttles[name]&.exceeded?(req) }
  end
end
```

**对我们的代理意味着什么**

- 一个出口 IP 背后挂着成百上千个访客时，最先爆的是 **`super-installers`（60 秒 3 次安装上报）**
  和 **`super-feedbackers`（10 秒 5 次反馈/统计）** —— 这正是「安装量上报 403/429」的来源，
  也和我们在 `search-worker.js` / `gfapi.js` 里看到的「403 立即换源」逻辑对得上。
- 一旦被判进 `throttle-banner`，**该 IP 一分钟内所有请求都被拒**（返回 429/403），
  这时换源比重试有效：这就是「并发竞速 + 顺序回退」设计的最初动机。
- `PENTESTER_QUERY_STRINGS` 说明：任何把用户可控查询串原样转发的代理，
  都可能被用户的恶意输入「顺手封掉」，转发前应该先把 `%2Fetc%2Fpasswd`、`bxss.me` 等串剥掉。

### 1.2 一个细节：`exceeded?` 被改写过

文件开头 monkey-patch 了 `Rack::Attack::Throttle#exceeded?`，让「是否超限」可以直接在
其他 rule 里查询（`Rack::Attack.throttles[name].exceeded?(req)`）。这也是 `throttle-banner`
能工作的前提：先看有没有越过限流，再决定是否封禁。

---

## 二、数据中心 IP 识别（`lib/data_centre_ips.rb`）

```ruby
DATA_SOURCE_IPCAT = 'https://raw.githubusercontent.com/growlfm/ipcat/main/datacenters.csv'
DATA_SOURCE_DBIP  = "https://download.db-ip.com/free/dbip-asn-lite-#{当前月份}.csv.gz"
DATA_CENTRE_ASN_NUMBERS = ['8075'(Azure), '16509'(AWS), '18450', '20473', '33763', '35830', '43444', '59651', '213954']
```

- 两份数据：`ipcat` 的机房 IP 段 CSV（IPv4，按行给出起止 IP）+ DB-IP 的 ASN 库（按 ASN 命中）。
- 解析后按起始 IP 排序，用二分查找（`bsearch_index`）判断某个 IP 是否落在机房段里。
- 结果缓存在 `Rails.cache`（1 天），DB-IP 下载失败时**只记 Sentry 然后当作没有数据**（失败开放）。

**对我们的代理意味着什么**

- 判定「机房 IP」的目的不是封站，而是限制**注册 / 登录 / 反馈**这类会被人刷的动作。
  官方站对「数据中心 IP」的处置策略散落在 `BannedUser`、`ShowsAds`、脚本导入等 concern 里，
  共同点：**浏览和下载基本不受影响，写入类动作会被拒**。
- 所以把一个爬虫/代理放在 VPS 上去直连官方站时，「能读不能写」是常态；
  镜像站只做只读展示时完全够用 —— 这也是我们把 `/gfapi`、`/gfinfo` 做成纯 GET 的原因。
- 反过来：如果哪天要在镜像上代理「登录」，必须用住宅出口，否则必然被 `data_centre?` 挡住。

---

## 三、Rails 层面的结构性防护

### 3.0 账号与内容层的护栏（与限流互补，不是 WAF）

这两块常被误当成「防火墙」，实际职责不同，但对镜像站的可用性影响一样大：

| 组件 | 位置 | 作用 | 对代理的含义 |
| --- | --- | --- | --- |
| `BannedUser` concern | `app/controllers/concerns/banned_user.rb` | 每个请求前 `before_action :banned?`；被封用户强制 `sign_out` 并跳回首页，闪一条带举报链接/封禁原因的提示 | 代理**不要**替用户保存登录态：被封账号的 Cookie 一旦被缓存/复用，读页面也会被强制登出 |
| `JsChecker` | `lib/js_checker.rb` | 用 MiniRacer（V8）在 `timeout: 500ms`、`max_memory: 20MB` 的沙箱里**只做语法解析**（包进 `function foo(){…}`，不执行）；JSON 允许通过 | 这是脚本提交侧的防线，不是请求侧；代理转发脚本正文时不需要（也不应该）跑它 |
| Akismet / Safe Browsing | `config/initializers/akismet.rb`、`lib/google_safe_browsing.rb` | 评论与 URL 的第三方信誉检查 | 与代理无关，但解释了「为什么某些脚本页会突然 404」——被判定恶意的脚本会下线 |

`JsChecker` 的两条工程细节值得抄：把用户代码包进函数体，既避免顶层 `return` 报语法错，
又保证**绝不执行**；`RuntimeError` 一律放行（沙箱里没有浏览器对象，报错不代表用户代码有问题）。

### 3.1 Host 白名单（`config/environments/production.rb`）

```ruby
config.hosts = %w[greasyfork.org update.greasyfork.org api.greasyfork.org
                  sleazyfork.org update.sleazyfork.org api.sleazyfork.org]
```

- Rails 的 `ActionDispatch::HostAuthorization` 会拒绝 Host 不在表里的请求（400/403）。
- **这是代理最重要的一条**：反代官方站时必须让 `Host` 保持 `greasyfork.org`（或表内域名）。
  - 在 Cloudflare Worker 里可以手动 `headers.set('Host', 'greasyfork.org')`；
  - 在 Node（undici）里**不能**覆盖 Host —— 只能用「URL 里就是该域名」的方式请求，
    或者自己用 `node:http` 发请求并显式写 `Host` 头（本项目选前者：直接请求官方域名）。
- 我们自己的镜像站后端（`sgejd-hdbidb-datanodeserver...`）回源时如果把 Host 写成自己的域名，
  上游 Rails 就会 400 —— 这类「换源后全 403」的问题，八成是这一条。

### 3.2 参数编码校验（`config/initializers/request_cleaner.rb`）

```ruby
def self.check_param_encoding(params)
  # :id 参数「清洗」而不是报错；scripts#user_js 等动作的 :name 直接置空
  # 其它非 UTF-8 字符串 → raise Rack::Utils::InvalidParameterError
end
```

- 作用：挡住「非法 UTF-8 / 编码炸弹 / 参数污染」这类请求（直接 400）。
- 对我们的代理：转发前**不要**做 `escape()` 往返，`URLSearchParams` 原样透传即可；
  一旦代理把字节重新编码错，就会稳定 400（而且看起来像「对方挂了」）。

### 3.3 没有启用的东西（重要，别被误导）

| 项 | 状态 | 说明 |
| --- | --- | --- |
| CSP（`content_security_policy.rb`） | **全部注释** | 只留了示例，线上没有 CSP 响应头 |
| Permissions-Policy | 空文件 | 无策略 |
| `config.force_ssl` | 注释 | TLS 在上游（Cloudflare）终止 |
| WAF / ModSecurity | 不存在 | 仓库里没有任何 WAF 规则 |
| 自研 bot 指纹 | 不存在 | 只有 UA 无关的 IP/频次判断 + 内容检查 |

所以「GreasyFork 的防火墙」= **Rack::Attack + Fail2Ban + 机房 IP + Host 白名单 + 参数校验**，
没有魔法，全部可以对齐复刻。

---

## 四、给我们这套 GFork 镜像的落地建议

1. **只读代理不要带 Cookie、不要带 Origin/Referer**：上游一律按匿名请求处理，
   既避开 CSRF 校验，也避免被当成登录会话滥用。
2. **安装上报 / 反馈这类写操作，本地化**：镜像站自己记（`analytics/`），
   不要转发到官方 `install-ping`，否则一个热门脚本就能把出口 IP 打进罚球区。
3. **查询串转发前做一次黑名单清洗**：`/etc/passwd`、`bxss.me`、`gethostbyname`
   这三类是明确的 pentest 特征，转过去等于自曝。
4. **出口 IP 要分散**：`super-installers` 是 60 秒 3 次，聚合流量必须多出口；
   我们的 `/gftls` 已经有 4 个边缘节点 + 2 个网关，权重上应该避免把流量全压在单点。
5. **失败语义要对齐**：403/429 立即换源（不重试同一源），5xx 冷却 60–120 秒，
   其它 4xx 直接返回给前端 —— 这套语义已经写在 `gateway/src/upstream.js` 里。
6. **回源必须改 Host**：如果将来用 `node:http` 自己发请求，别忘了 `headers.Host = 'greasyfork.org'`；
   用 `fetch` 时 URL 的 host 就是 Host，不要再手动加。

---

## 五、复刻 checklist（如果要在自己的镜像上实现同等级防护）

- [ ] 注册：3 次/小时/IP + 3 次/小时/163 邮箱域
- [ ] 登录：10 次/10 分钟/邮箱 + 10 次/小时/IP
- [ ] 安装上报：3 次/60 秒/IP
- [ ] 反馈 / 统计：5 次/10 秒/IP
- [ ] 讨论发帖：5 次/10 秒/IP
- [ ] 扫描器特征串：3 次/10 分钟 → 封 5 分钟
- [ ] 越限后再来一次 → 封 1 分钟（罚球区）
- [ ] 机房 IP 只限制写操作，不限制读
- [ ] Host 白名单 + 参数编码校验
