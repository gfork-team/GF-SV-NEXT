/**
 * EdgeOne 边缘函数：把站点的同源 `POST /api/collect` 转发到**公网**统计服务。
 *
 * 部署：EdgeOne 控制台 → 边缘函数 → 新建 → 粘贴本文件 → 绑定路由 `/api/collect`
 *       → 环境变量 `STATS_URL`（例：`https://stats.example.com`）、`INGEST_TOKEN`。
 *
 * ## 为什么必须写这个文件
 *
 * 统计服务目前跑在 R5C（`192.168.100.1:8788`，RFC1918 内网）。EdgeOne 的回源与
 * 边缘函数都从腾讯公网边缘节点发起请求，**够不到内网地址**（已确认硬结论）。
 * 所以要么给内网机加隧道（Cloudflare Tunnel / frp），要么把统计服务放到公网 VPS；
 * 这个函数只负责「同源转发」，目标地址是公网可达的那个。
 *
 * ## 三条实现要点（踩过就会丢数据）
 *
 * 1. **不要在边缘函数里 `await request.text()` / `.json()`**：埋点请求可能是 gzip
 *    body，解成字符串再发出去就破坏了 `Content-Encoding` 与实际字节，服务端 gunzip 失败 → 400。
 *    直接把 `request.body` 这个流转过去。
 * 2. **`x-gf-token` 用来过服务端 `INGEST_TOKEN` 校验**，值从环境变量注入，不写死。
 * 3. 响应也按流回传，只补 `Cache-Control: no-store` 与 CORS 头；
 *    `sendBeacon` 路径不能带自定义头，所以不要依赖客户端设 `Content-Type` 之外的东西。
 */

const DEFAULT_PATH = '/api/collect';

export default {
	async fetch(request, env) {
		const origin = request.headers.get('origin') || '';
		const allowOrigin = env?.ALLOW_ORIGIN || origin || '*';

		if (request.method === 'OPTIONS') {
			return new Response(null, {
				status: 204,
				headers: {
					'access-control-allow-origin': allowOrigin,
					'access-control-allow-methods': 'POST, OPTIONS',
					'access-control-allow-headers': 'content-type, content-encoding',
					'access-control-max-age': '600',
					vary: 'Origin'
				}
			});
		}

		if (request.method !== 'POST') {
			return new Response('Method Not Allowed', { status: 405 });
		}

		const base = (env?.STATS_URL || '').replace(/\/+$/, '');
		if (!base) {
			return new Response(JSON.stringify({ error: 'stats-not-configured' }), {
				status: 503,
				headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
			});
		}

		const headers = new Headers(request.headers);
		headers.delete('host');
		// 用边缘注入的真实信息覆盖客户端可伪造的头
		headers.set('x-gf-country', request.headers.get('eo-client-ipcountry') || '');
		headers.set('x-gf-client-ip', request.headers.get('eo-client-ip') || '');
		if (env?.INGEST_TOKEN) headers.set('x-gf-token', env.INGEST_TOKEN);

		let upstream;
		try {
			upstream = await fetch(`${base}${DEFAULT_PATH}`, {
				method: 'POST',
				headers,
				// 关键：流转发，保住 gzip 字节
				body: request.body
			});
		} catch (e) {
			return new Response(JSON.stringify({ error: 'stats-unreachable' }), {
				status: 502,
				headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
			});
		}

		const out = new Headers(upstream.headers);
		out.set('cache-control', 'no-store');
		out.set('access-control-allow-origin', allowOrigin);
		out.set('vary', 'Origin');
		out.delete('content-length');

		return new Response(upstream.body, { status: upstream.status, headers: out });
	}
};
