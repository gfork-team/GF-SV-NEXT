/**
 * /gfapi 与 /gfdown —— 原样透传 + 文本改写（原 gfapi.js / gfdown.js）
 *
 * 用途不同的两条链，规则也不同：
 * - `/gfapi/*`：给页面/接口用的通用镜像（把响应体里的 greasyfork.org 换成 .org.cn）。
 * - `/gfdown/*`：脚本本体与更新检查（多一步 @connect 改写，让油猴允许国内域名）。
 *
 * 文本之外的响应（图片、字体、二进制）直接流式转发，不落内存、不进缓存。
 */

import { Readable } from 'node:stream';
import { config } from '../config.js';
import { cached } from '../cache.js';
import { log } from '../log.js';
import { send } from '../http.js';

const NO_BODY = new Set(['GET', 'HEAD']);
const TEXT_JSON = /text|json/i;
const TEXT_ONLY = /text/i;

/** /gfapi 的文本改写 */
function rewriteApi(content) {
	return content.replace(/greasyfork\.org\//g, 'greasyfork.org.cn/');
}

/** /gfdown 的文本改写：@connect 要在域名替换之前做，否则匹配不到 */
function rewriteDown(content) {
	return content
		.replace(/@connect\s+greasyfork\.org/g, '@connect greasyfork.org.cn')
		.replace(/@connect\s+update\.greasyfork\.org/g, '@connect update.greasyfork.org.cn')
		.replace(/@connect\s+api\.greasyfork\.org/g, '@connect api.greasyfork.org.cn')
		.replace(/greasyfork\.org\//g, 'greasyfork.org.cn/');
}

function pickHeaders(upstreamRes) {
	const headers = {};
	for (const [key, value] of upstreamRes.headers) {
		const lower = key.toLowerCase();
		// content-length / encoding 交给本层重新算；其余安全头在静态站会重复，丢掉
		if (['content-length', 'content-encoding', 'transfer-encoding', 'connection'].includes(lower)) continue;
		headers[lower] = value;
	}
	return headers;
}

/**
 * @param {'api'|'down'} kind
 */
export async function handleProxy(req, res, url, kind) {
	const prefix = kind === 'api' ? '/gfapi' : '/gfdown';
	const upstreamPath = url.pathname.slice(prefix.length) || '/';
	const target = `https://${config.siteHost}${upstreamPath}${url.search}`;
	const ttlSec = kind === 'api' ? config.ttl.api : config.ttl.down;
	const nodeName = kind === 'api' ? 'API' : 'UPDATE';

	// 只对幂等 GET/HEAD 走缓存
	if (!NO_BODY.has(req.method)) {
		return forwardStream(req, res, target, nodeName);
	}

	const cacheKey = `proxy:${kind}:${upstreamPath}${url.search}`;
	const hit = await cached(cacheKey, async () => {
		const upstreamRes = await fetch(target, {
			method: req.method,
			redirect: 'follow',
			headers: {
				'user-agent': String(req.headers['user-agent'] || 'Mozilla/5.0'),
				accept: String(req.headers.accept || '*/*'),
				'accept-encoding': 'identity',
				node: nodeName
			},
			signal: AbortSignal.timeout(config.upstreamTimeoutMs)
		}).catch((e) => {
			log.warn('proxy: upstream error', { target, error: e?.message });
			return null;
		});

		if (!upstreamRes) return null;
		if (upstreamRes.status >= 400) return null;

		const contentType = upstreamRes.headers.get('content-type') || '';
		const isText = kind === 'api' ? TEXT_JSON.test(contentType) : TEXT_ONLY.test(contentType);

		if (!isText) {
			// 二进制不进缓存：直接标记为「不缓存」，由调用方流式转发
			return { binary: true, upstreamRes };
		}

		const body = await upstreamRes.text();
		const rewritten = kind === 'api' ? rewriteApi(body) : rewriteDown(body);
		return {
			body: Buffer.from(rewritten, 'utf8'),
			ttlSec,
			meta: { contentType },
			headers: pickHeaders(upstreamRes)
		};
	}).catch(() => null);

	if (!hit) {
		// 与边缘版一致的兜底：上游挂了就 302 去一个稳定页面，别把错误页给用户
		res.writeHead(302, { location: 'https://www.baidu.com/' });
		res.end();
		return;
	}

	if (hit.binary && hit.upstreamRes) return forwardStream(req, res, target, nodeName);

	const headers = {
		...hit.headers,
		'content-type': hit.meta?.contentType || 'text/plain; charset=utf-8',
		'cache-control': `public, max-age=${ttlSec}`,
		'x-gw-cache': hit.fromCache ? 'hit' : 'miss'
	};
	send(req, res, 200, hit.body, headers);
}

/** 二进制 / 非幂等：直接流式转发，不经过缓存 */
async function forwardStream(req, res, target, nodeName) {
	let upstreamRes;
	try {
		upstreamRes = await fetch(target, {
			method: req.method,
			redirect: 'follow',
			headers: {
				'user-agent': String(req.headers['user-agent'] || 'Mozilla/5.0'),
				accept: String(req.headers.accept || '*/*'),
				'accept-encoding': 'identity',
				node: nodeName
			},
			signal: AbortSignal.timeout(config.upstreamTimeoutMs)
		});
	} catch (e) {
		log.warn('proxy: stream upstream error', { target, error: e?.message });
		res.writeHead(302, { location: 'https://www.baidu.com/' });
		res.end();
		return;
	}

	if (upstreamRes.status >= 400) {
		res.writeHead(302, { location: 'https://www.baidu.com/' });
		res.end();
		return;
	}

	const headers = pickHeaders(upstreamRes);
	headers['cache-control'] = `public, max-age=${config.ttl.proxy ?? config.ttl.api}`;
	res.writeHead(upstreamRes.status, headers);

	if (!upstreamRes.body || req.method === 'HEAD') {
		res.end();
		return;
	}
	Readable.fromWeb(upstreamRes.body).pipe(res);
}
