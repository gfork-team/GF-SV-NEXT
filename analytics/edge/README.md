# ESA 边缘函数配置

`collect.js` 是采集入口的参考实现，绑定在**站点同源**的 `/api/collect` 上：

```
浏览器 ──POST /api/collect──▶ ESA 边缘函数 ──压缩/采样/校验──▶ Docker 源站 :8787/api/collect
```

## 控制台需要配的变量

| 变量              | 示例                             | 说明                                               |
| ----------------- | -------------------------------- | -------------------------------------------------- |
| `ORIGIN`          | `https://stats-origin:8787`      | Docker 服务的地址（内网/公网均可，建议只开给 ESA） |
| `INGEST_TOKEN`    | 一串随机值                       | 与容器同名环境变量一致；源站只收带这个头的请求     |
| `ALLOWED_ORIGINS` | `https://home.greasyfork.org.cn` | 允许的 Origin 列表（逗号分隔）                     |
| `SAMPLE_RATE`     | `1`                              | 边缘采样比例；`0.5` = 只转发一半事件               |
| `MAX_BODY_BYTES`  | `16384`                          | 请求体上限（压缩后字节）                           |

## 路由

- `/api/collect`（POST）：只走边缘函数，**不要**给静态站加这条路由。
- 其余路径：保持原来的静态托管规则（HTML 必须 `no-cache`）。

## 国家码与客户端 IP

源站的国家分布来自 `x-gf-country`，限流按 `x-forwarded-for`。按运行时二选一：

- ESA 控制台可以直接给边缘函数注入地理/客户端 IP 请求头（不同套餐入口名不同，
  把自己的字段名映射过来即可）；源站认 `x-gf-country` 与 `x-forwarded-for`；
- 或使用 Workers 风格的 `request.cf.country`，`collect.js` 已经优先读前者。

拿不到国家就写 `-`，统计里会显示「未知」，不影响其它指标；拿不到 IP 时源站按边缘出口 IP
限流，建议把 `RATE_LIMIT_PER_MINUTE` 调大或只用 `INGEST_TOKEN` 控源。

## 回源压缩

`collect.js` 在请求体 >1KB 且未压缩时用 `CompressionStream` gzip 一次再回源；
浏览器侧也会尽量 gzip。两边都不会重复压缩（有 `content-encoding` 就跳过）。

## 部署顺序

1. 先起 Docker 服务（见 `../README.md`），确认 `/health` 返回 `{"ok":true}`；
2. 配好 `INGEST_TOKEN` 后，在 ESA 创建边缘函数并绑定 `/api/collect`；
3. 用 `curl` 打一发：

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST 'https://home.greasyfork.org.cn/api/collect' \
  -H 'content-type: application/json' -H 'origin: https://home.greasyfork.org.cn' \
  -d '{"s":1,"i":"test-visitor","e":[["p","/zh-hans","zh-hans","-"]]}'
# 期望 204
```

4. 打开 `https://home.greasyfork.org.cn/admin` 用 `ADMIN_TOKEN` 登录，看 PV/UV 有没有 +1。
