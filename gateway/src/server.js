/**
 * GFork 自建网关（R5C / VPS 通用）
 *
 * 一个进程，四条 API + 一套兼容页镜像：
 *   /gftls/{ss}          搜索（原 search-worker.js）
 *   /gfinfo/…            详情 / 反馈 / 讨论 / 作者（原 info-worker.js）
 *   /gfapi/*             通用透传（原 gfapi.js）
 *   /gfdown/*            脚本本体 / 更新检查（原 gfdown.js）
 *   /healthz             探活（前端智能路由用它判断「这个网关在不在家」）
 *   /gw/stats            缓存与计数（只读，方便在 R5C 上看负载）
 *   其余路径              兼容页镜像（原 siteproxy/worker.js）
 *
 * 设计目标：零依赖、内存可预测、单 key 并发只打一次上游。
 */

import http from 'node:http';
import { config } from './config.js';
import { cache } from './cache.js';
import { handleSearch } from './routes/search.js';
import { handleInfo } from './routes/info.js';
import { handleProxy } from './routes/proxy.js';
import { handleCompat } from './routes/compat.js';
import { log } from './log.js';
import { preflight, readBody, sendJson, sendText } from './http.js';

const API_PREFIXES = ['/gftls', '/gfinfo', '/gfapi', '/gfdown'];

const started = Date.now();
const counters = { requests: 0, api: 0, compat: 0, errors: 0, byRoute: Object.create(null) };

function bump(route) {
	counters.requests++;
	counters.byRoute[route] = (counters.byRoute[route] || 0) + 1;
}

function wantsCompat(host) {
	if (config.compatHosts.length === 0) return true;
	return config.compatHosts.includes(String(host || '').split(':')[0]);
}

/** POST /gftls/{ss}：把表单体 + 查询串合并成一个 URLSearchParams */
async function searchParamsOf(req, url, ssFromPath) {
	const params = new URLSearchParams(url.searchParams);
	if (req.method === 'POST') {
		const raw = await readBody(req);
		new URLSearchParams(raw.toString('utf8')).forEach((value, key) => params.set(key, value));
	}
	if (ssFromPath) params.set('ss', ssFromPath);
	return params;
}

async function route(req, res) {
	const host = req.headers.host || '';
	const url = new URL(req.url || '/', `http://${host || 'localhost'}`);
	const path = url.pathname;

	if (req.method === 'OPTIONS') return preflight(req, res);

	if (path === '/healthz') {
		bump('healthz');
		return sendJson(
			req,
			res,
			200,
			{
				ok: true,
				mode: config.mode,
				node: 'gfork-gateway',
				uptimeSec: Math.round((Date.now() - started) / 1000),
				cache: cache.stats()
			},
			{ 'cache-control': 'no-store' }
		);
	}

	if (path === '/gw/stats' || path === '/gw/health') {
		bump('stats');
		return sendJson(
			req,
			res,
			200,
			{
				ok: true,
				startedAt: new Date(started).toISOString(),
				uptimeSec: Math.round((Date.now() - started) / 1000),
				counters,
				cache: cache.stats(),
				mode: config.mode,
				ttl: config.ttl,
				upstreams: {
					site: config.siteHost,
					info: config.infoHosts,
					search: config.searchUpstreams.map((u) => u.host + u.path),
					compat: config.compatUpstreams
				}
			},
			{ 'cache-control': 'no-store' }
		);
	}

	const isApiPath = API_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

	if (config.mode === 'compat' && !isApiPath) {
		bump('compat');
		return handleCompat(req, res, url);
	}

	if (config.mode === 'all' && !isApiPath && wantsCompat(host)) {
		bump('compat');
		return handleCompat(req, res, url);
	}

	if (!isApiPath) {
		bump('404');
		return sendJson(req, res, 404, { error: 'not_found', path }, { 'cache-control': 'no-store' });
	}

	if (path === '/gftls' || path.startsWith('/gftls/')) {
		bump('gftls');
		counters.api++;
		const ssFromPath = path.startsWith('/gftls/') ? path.slice('/gftls/'.length).split('/')[0] : '';
		const params = await searchParamsOf(req, url, ssFromPath);
		const ss = ssFromPath || url.searchParams.get('ss') || '';
		return handleSearch(req, res, params, { ss });
	}

	if (path.startsWith('/gfinfo')) {
		bump('gfinfo');
		counters.api++;
		return handleInfo(req, res, url);
	}

	if (path === '/gfapi' || path.startsWith('/gfapi/')) {
		bump('gfapi');
		counters.api++;
		return handleProxy(req, res, url, 'api');
	}

	bump('gfdown');
	counters.api++;
	return handleProxy(req, res, url, 'down');
}

const server = http.createServer((req, res) => {
	const startedAt = process.hrtime.bigint();
	res.on('finish', () => {
		if (Math.random() > config.logSample) return;
		const ms = Number(process.hrtime.bigint() - startedAt) / 1e6;
		log.debug('request', {
			method: req.method,
			path: req.url,
			status: res.statusCode,
			ms: Math.round(ms)
		});
	});

	Promise.resolve()
		.then(() => route(req, res))
		.catch((e) => {
			counters.errors++;
			log.error('request failed', { path: req.url, error: e?.message });
			if (!res.headersSent) {
				const status = e?.status && Number.isInteger(e.status) ? e.status : 500;
				sendText(req, res, status, `Gateway error: ${e?.message || 'unknown'}`);
			} else {
				res.end();
			}
		});
});

// 上游都是 TLS，长连接复用能省掉大量握手；R5C 上行本来就不快
server.keepAliveTimeout = 65_000;
server.headersTimeout = 70_000;
server.requestTimeout = 30_000;

server.listen(config.port, config.host, () => {
	log.info('gateway listening', {
		port: config.port,
		host: config.host,
		mode: config.mode,
		site: config.siteHost
	});
});

for (const signal of ['SIGTERM', 'SIGINT']) {
	process.on(signal, () => {
		log.info('shutting down', { signal });
		server.close(() => process.exit(0));
		setTimeout(() => process.exit(0), 5000).unref();
	});
}

process.on('unhandledRejection', (reason) => {
	counters.errors++;
	log.error('unhandledRejection', { error: reason?.message || String(reason) });
});
