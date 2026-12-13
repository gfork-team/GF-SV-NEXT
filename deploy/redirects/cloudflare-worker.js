/**
 * GFork 域名收敛（需求 7）：gfork.dahi.icu → 301 → greasyfork.org.cn
 *
 * 三种环境任选其一：
 * 1. Cloudflare Worker（域名托管在 CF，最省事）—— 本文件；
 * 2. EdgeOne 规则 —— 见 `edgeone-rules.json`；
 * 3. 自己的 nginx —— 见 `gfork.dahi.icu.nginx.conf`。
 *
 * 约定：
 * - 一律 301（永久），不用 302：只有 301 才会把旧域名的权重传给新地址；
 * - 原样保留路径 + 查询串，旧链接不会 404；
 * - `/favicon.ico`、`/robots.txt` 也照样跳 —— 让搜索引擎把旧站整体并过去。
 */

const TARGET = 'https://greasyfork.org.cn';

export default {
	async fetch(request) {
		const url = new URL(request.url);
		// 301 到主域，pathname + search 原样带走
		const location = `${TARGET}${url.pathname}${url.search}`;

		return new Response(null, {
			status: 301,
			headers: {
				location,
				// 让浏览器/CDN 把这条 301 也缓存住，减少回源
				'cache-control': 'public, max-age=86400',
				// 明确告诉搜索引擎这是同一个站点的新地址
				link: `<${TARGET}/>; rel="canonical"`
			}
		});
	}
};
