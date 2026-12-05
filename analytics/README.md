# GFork 内置统计

零依赖（Node 22 内置 `node:sqlite` + `node:http`）、单容器、按天聚合的访问统计。
面向「PV 不大、但不想把数据交给第三方」的静态站：体积小、写入少、部署只有一条命令。

```
浏览器 ──fetch/sendBeacon(gzip)──▶ ESA 边缘函数 ──采样/压缩──▶ Docker(Node+SQLite)
                                                                   │
                                                        /admin ◀────┘（口令登录的仪表盘）
```

- 前端：`src/lib/audit.ts`（站点侧唯一的采集客户端），默认打到同源 `/api/collect`。
- 边缘：`edge/collect.js`（ESA 边缘函数参考实现），见 [edge/README.md](edge/README.md)。
- 源站：本目录（`src/server.js`），只做「聚合写入 + 后台查询」。

## 为什么负载最小

| 决策                     | 效果                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------- |
| 只存聚合行               | 每天的行数 ≈ 路径×语言×来源×国家×设备 的基数，不随 PV 线性增长；400 天数据通常 < 100MB |
| 一批一个事务             | 几十个事件只碰一次磁盘；`synchronous=NORMAL` + WAL，写入不逐条 fsync                   |
| 请求体先限流再解压       | 压缩后 >16KB 直接 413，解压后还有 8 倍上限兜底，挡掉放大攻击                           |
| 边缘采样                 | `SAMPLE_RATE<1` 时边缘直接回 204，源站一字节都不用出                                   |
| 无框架、无 ORM、无图表库 | 镜像只多 100KB 左右；仪表盘是 1 个 HTML + 1 个 JS + 1 个 CSS                           |
| 后台走聚合查询           | 主键 `(day, …)` 前缀扫描，SQLite 不需要建额外索引                                      |

## 传输大小

事件用「单字母 code + 数组」而不是对象，字段名只出现一次：

```json
{ "s": 1, "i": "<visitor>", "e": [["p", "/zh-hans", "zh-hans", "google.com"]] }
```

- 一次普通 PV + cookie id ≈ **70–90 字节**；同一批塞多条后平均更低。
- 浏览器端 `CompressionStream('gzip')` 在 payload 较大时压缩；`sendBeacon` 不能带
  `Content-Encoding`，所以服务端用 **gzip 魔数（1f 8b）嗅探** 解压，两种通道都兼容。
- 边缘函数对 >1KB 的未压缩请求再 gzip 一次（有 `content-encoding` 时跳过，不会二次压缩）。

## 数据模型（SQLite）

```sql
pv(day, path, lang, ref, country, device, n)  -- 聚合行，冲突时 n = n + 1
uv(day, vid)                                  -- 访客按天去重，vid 是 cookie 的 sha256 前 16 位
ev(day, type, name, n)                        -- 搜索词 / 错误信息聚合
```

- 天按 `TZ_OFFSET_MINUTES`（默认 +480）切分。
- 访客 id 来自站点 cookie `gf_vid`；**库里只有哈希**，不存原值。
- 机器人（UA 匹配 `bot|crawl|spider|…`）的 PV 照记，但**不进 UV**。
- 不存 IP、不存 UA 原文、不存完整 URL 查询串（路径只留 pathname）。

## 快速开始

```bash
cd analytics
cp .env.example .env        # 至少改 ADMIN_TOKEN / INGEST_TOKEN
docker compose up -d --build
open http://127.0.0.1:8787/admin
```

不要 Docker 也可以直接跑（有 Node 22 就行）：

```bash
cd analytics
ADMIN_TOKEN=dev INGEST_TOKEN=dev COOKIE_SECURE=0 node --disable-warning=ExperimentalWarning src/server.js
# http://127.0.0.1:8787/admin
```

## 环境变量

| 变量                    | 默认            | 说明                                              |
| ----------------------- | --------------- | ------------------------------------------------- |
| `PORT`                  | `8787`          | 监听端口                                          |
| `DB_PATH`               | `data/stats.db` | SQLite 文件路径                                   |
| `ADMIN_TOKEN`           | 空              | 后台口令；为空时后台返回 503（不会裸奔）          |
| `SESSION_SECRET`        | 同口令          | 会话 HMAC 密钥；改口令会话立即失效                |
| `INGEST_TOKEN`          | 空              | 边缘函数共享密钥；设置后采集接口要求 `x-gf-token` |
| `ALLOWED_ORIGINS`       | 站点域名        | 允许的采集 Origin，逗号分隔                       |
| `RETENTION_DAYS`        | `400`           | 聚合数据保留天数                                  |
| `MAX_BODY_BYTES`        | `16384`         | 请求体上限（压缩后）                              |
| `MAX_EVENTS`            | `40`            | 单批事件数上限                                    |
| `SAMPLE_RATE`           | `1`             | 源站二次采样（0–1）                               |
| `TRUST_PROXY`           | `0`             | 是否信任 `x-forwarded-for`（容器前置网关时开启）  |
| `COOKIE_SECURE`         | `1`             | 本地 http 调试设 `0`，否则浏览器不保存会话 cookie |
| `TZ_OFFSET_MINUTES`     | `480`           | 「一天」的时区偏移（UTC+8）                       |
| `RATE_LIMIT_PER_MINUTE` | `120`           | 采集接口每 IP 每分钟请求上限                      |

## 后台

- `/admin`：口令登录 → 7/30/90 天趋势、PV/UV、热门页面、来源、国家、设备、语言、搜索/错误。
- `/api/overview?days=30`：同一份数据，`Authorization: Bearer $ADMIN_TOKEN` 也可直接取，方便接监控。
- `/health`：容器 HEALTHCHECK 与探活用，返回库文件大小与运行时长。

## 隐私与合规

- 不采集 IP（只在内存里做限流，不落盘）；不采集 UA 原文；不采集完整 URL。
- 访客 cookie 是**站点自己域名**的 `gf_vid`（1 年，`SameSite=Lax`），不是统计服务域的第三方 cookie；
  服务端优先用请求体里的 id（跨域部署时也能用），同源部署时 cookie 直接随请求带上。
- 数据保留 400 天，每天自动清理；想更短改 `RETENTION_DAYS`。

## 备份 / 迁移

SQLite 单文件：`docker compose exec stats sh -c 'cp /data/stats.db /data/backup.db'` 后从卷里取走；
或者直接备份卷。恢复时停容器、覆盖 `/data/stats.db`、启动即可。

## 测试

```bash
cd analytics && npm test
```

- `test/smoke.mjs`：起临时库 + 临时端口，走完「明文/gzip 采集 → 聚合 → 登录 → 后台查询 →
  401/403/413 限流」，最后清理临时文件。
- `test/edge.test.mjs`：用 mock fetch 验证边缘函数（预检、Origin 拦截、采样、体积上限、
  回源 gzip、密钥注入），不需要真的部署 ESA。
