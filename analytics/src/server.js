/**
 * GFork 内置统计服务。
 *
 * 零依赖：只用 node:http / node:zlib / node:sqlite，不需要 npm install。
 *
 * 路由：
 *   POST /api/collect   采集（同源或跨域，压缩体；边缘函数也会转发到这里）
 *   GET  /api/overview  后台数据（需要会话或 Bearer 口令）
 *   GET  /health        探活（容器 HEALTHCHECK 用）
 *   GET  /admin         后台（未登录显示登录页）
 *   POST /admin/login   口令登录
 *   POST /admin/logout  退出
 *
 * 负载控制：
 * - 请求体先按压缩字节数限流（默认 16KB），解压后再按 8 倍上限兜底；
 * - 一批事件只做一次 SQLite 事务，聚合写入，不落原始事件；
 * - 后台接口按天聚合，行数由维度基数决定，不随 PV 线性增长。
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { close, ingest, open, overview, prune, stats } from './store.js';
import { parsePayload } from './ingest.js';
import {
	adminEnabled,
	checkToken,
	clearSessionCookie,
	createSession,
	parseCookies,
	sessionCookie,
	SESSION_COOKIE,
	verifySession
} from './auth.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_DIR = path.resolve(HERE, '..', 'admin');
const STATIC_FILES = new Map([
	['/admin/app.css', { file: 'app.css', type: 'text/css; charset=utf-8' }],
	['/admin/app.js', { file: 'app.js', type: 'text/javascript; charset=utf-8' }]
]);

const startedAt = Date.now();
const rate = new Map();

function log(...args) {
	console.log(new Date().toISOString(), ...args);
}

function clientIp(req) {
	if (config.trustProxy) {
		const forwarded = req.headers['x-forwarded-for'];
		if (forwarded) return String(forwarded).split(',')[0].trim();
	}
	return req.socket.remoteAddress || '-';
}

/** 简单的内存令牌桶：每分钟每 IP 限 N 个请求 */
function limited(ip) {
	const now = Date.now();
	const slot = rate.get(ip);
	if (!slot || now > slot.reset) {
		rate.set(ip, { count: 1, reset: now + 60_000 });
		if (rate.size > 5000) {
			for (const [key, value] of rate) if (now > value.reset) rate.delete(key);
		}
		return false;
	}
	slot.count += 1;
	return slot.count > config.rateLimitPerMinute;
}

function corsHeaders(req) {
	const origin = req.headers.origin || '';
	if (!origin || !config.allowedOrigins.includes(origin)) return {};
	return {
		'Access-Control-Allow-Origin': origin,
		'Access-Control-Allow-Methods': 'POST, OPTIONS',
		'Access-Control-Allow-Headers': 'content-type, content-encoding, x-gf-token',
		'Access-Control-Max-Age': '86400',
		Vary: 'Origin'
	};
}

function send(req, res, status, body, headers = {}) {
	const accept = String(req.headers['accept-encoding'] || '');
	const buffer = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
	const out = { 'Content-Type': 'text/plain; charset=utf-8', ...headers };
	const compressible = /^(text\/|application\/(json|javascript))/.test(String(out['Content-Type']));
	if (compressible && buffer.length > 512 && accept.includes('gzip')) {
		const gz = zlib.gzipSync(buffer, { level: 6 });
		out['Content-Encoding'] = 'gzip';
		out.Vary = out.Vary || 'Accept-Encoding';
		res.writeHead(status, { ...out, 'Content-Length': gz.length });
		res.end(req.method === 'HEAD' ? undefined : gz);
		return;
	}
	res.writeHead(status, { ...out, 'Content-Length': buffer.length });
	res.end(req.method === 'HEAD' ? undefined : buffer);
}

function json(req, res, status, data, headers = {}) {
	send(req, res, status, JSON.stringify(data), {
		'Content-Type': 'application/json; charset=utf-8',
		'Cache-Control': 'no-store',
		...headers
	});
}

function readBody(req, limit) {
	return new Promise((resolve, reject) => {
		const chunks = [];
		let size = 0;
		let over = false;
		// 超限后不再缓存，但继续把剩余字节读掉，否则直接 destroy 会让客户端收到
		// socket reset 而不是 413。硬上限再给 4 倍，防止有人拿超大包耗内存。
		const drainCap = limit * 4;
		req.on('data', (chunk) => {
			size += chunk.length;
			if (!over && size > limit) {
				over = true;
				chunks.length = 0;
			}
			if (over && size > drainCap) {
				req.destroy();
				reject(Object.assign(new Error('too-large'), { status: 413 }));
				return;
			}
			if (!over) chunks.push(chunk);
		});
		req.on('end', () => {
			if (over) reject(Object.assign(new Error('too-large'), { status: 413 }));
			else resolve(Buffer.concat(chunks));
		});
		req.on('error', reject);
	});
}

function sessionOf(req) {
	const cookies = parseCookies(req.headers.cookie);
	return verifySession(cookies[SESSION_COOKIE]);
}

function authed(req) {
	if (sessionOf(req)) return true;
	const header = String(req.headers.authorization || '');
	const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
	return token ? checkToken(token) : false;
}

function serveAdminFile(name, type, req, res) {
	const file = path.join(ADMIN_DIR, name);
	fs.readFile(file, (error, data) => {
		if (error) return json(req, res, 500, { error: 'admin-asset-missing' });
		send(req, res, 200, data, {
			'Content-Type': type,
			'Cache-Control': 'no-cache',
			'X-Content-Type-Options': 'nosniff'
		});
	});
}

function adminPage(req, res, authedNow, error) {
	const file = path.join(ADMIN_DIR, authedNow ? 'index.html' : 'login.html');
	fs.readFile(file, (readError, data) => {
		if (readError) return json(req, res, 500, { error: 'admin-page-missing' });
		let body = data.toString('utf8');
		if (!authedNow) {
			body = body.replace(
				'{{error}}',
				error ? '<p class="login__error">口令不正确，请重试。</p>' : ''
			);
		}
		send(req, res, 200, body, {
			'Content-Type': 'text/html; charset=utf-8',
			'Cache-Control': 'no-store',
			'X-Frame-Options': 'DENY',
			'X-Content-Type-Options': 'nosniff',
			'Referrer-Policy': 'same-origin',
			'Content-Security-Policy':
				"default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'"
		});
	});
}

async function handleCollect(req, res) {
	const ip = clientIp(req);
	if (limited(ip)) return json(req, res, 429, { error: 'rate-limited' }, corsHeaders(req));

	if (config.ingestToken) {
		const token = String(req.headers['x-gf-token'] || '');
		const expected = config.ingestToken;
		const a = crypto.createHash('sha256').update(token).digest();
		const b = crypto.createHash('sha256').update(expected).digest();
		if (!crypto.timingSafeEqual(a, b))
			return json(req, res, 403, { error: 'forbidden' }, corsHeaders(req));
	}

	let body;
	try {
		body = await readBody(req, config.maxBodyBytes);
	} catch (error) {
		return json(req, res, error.status || 400, { error: error.message }, corsHeaders(req));
	}

	let parsed;
	try {
		parsed = parsePayload(body, req.headers);
	} catch (error) {
		return json(req, res, error.status || 400, { error: error.message }, corsHeaders(req));
	}

	if (parsed.events.length > 0) {
		try {
			ingest(parsed.events, { ...parsed.ctx, vid: parsed.vid });
		} catch (error) {
			log('ingest failed:', error.message);
			return json(req, res, 500, { error: 'storage' }, corsHeaders(req));
		}
	}

	res.writeHead(204, corsHeaders(req));
	res.end();
}

function handleOverview(req, res, url) {
	if (!authed(req)) return json(req, res, 401, { error: 'unauthorized' });
	const days = Number(url.searchParams.get('days') || '30');
	try {
		json(req, res, 200, overview(days));
	} catch (error) {
		log('overview failed:', error.message);
		json(req, res, 500, { error: 'query' });
	}
}

async function handleLogin(req, res) {
	if (!adminEnabled()) return json(req, res, 503, { error: 'admin-disabled' });
	const body = await readBody(req, 4096);
	const params = new URLSearchParams(body.toString('utf8'));
	if (!checkToken(params.get('token') || '')) {
		res.writeHead(303, { Location: '/admin?e=1', 'Cache-Control': 'no-store' });
		return res.end();
	}
	res.writeHead(303, {
		Location: '/admin',
		'Set-Cookie': sessionCookie(createSession()),
		'Cache-Control': 'no-store'
	});
	res.end();
}

export function createServer() {
	open();
	const pruned = prune();
	if (pruned > 0) log(`pruned ${pruned} rows`);
	const timer = setInterval(() => {
		try {
			prune();
		} catch (error) {
			log('prune failed:', error.message);
		}
	}, 6 * 3_600_000);
	timer.unref();

	const server = http.createServer(async (req, res) => {
		const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
		try {
			if (req.method === 'OPTIONS' && url.pathname === '/api/collect') {
				res.writeHead(204, corsHeaders(req));
				return res.end();
			}
			if (url.pathname === '/health') {
				return json(req, res, 200, {
					ok: true,
					uptime: Math.round((Date.now() - startedAt) / 1000),
					db: stats()
				});
			}
			if (url.pathname === '/api/collect' || url.pathname === '/c') {
				if (req.method !== 'POST') return json(req, res, 405, { error: 'method' });
				return await handleCollect(req, res);
			}
			if (url.pathname === '/api/overview') {
				if (req.method !== 'GET') return json(req, res, 405, { error: 'method' });
				return handleOverview(req, res, url);
			}
			if (url.pathname === '/admin/login' && req.method === 'POST') {
				return await handleLogin(req, res);
			}
			if (url.pathname === '/admin/logout' && req.method === 'POST') {
				res.writeHead(303, {
					Location: '/admin',
					'Set-Cookie': clearSessionCookie(),
					'Cache-Control': 'no-store'
				});
				return res.end();
			}
			if (url.pathname === '/admin' || url.pathname === '/admin/') {
				if (req.method !== 'GET') return json(req, res, 405, { error: 'method' });
				return adminPage(req, res, sessionOf(req), url.searchParams.get('e') === '1');
			}
			const staticFile = STATIC_FILES.get(url.pathname);
			if (staticFile && req.method === 'GET') {
				return serveAdminFile(staticFile.file, staticFile.type, req, res);
			}
			if (url.pathname === '/') {
				res.writeHead(302, { Location: '/admin' });
				return res.end();
			}
			json(req, res, 404, { error: 'not-found' });
		} catch (error) {
			log('request failed:', error.message);
			if (!res.headersSent) json(req, res, 500, { error: 'server' });
			else res.end();
		}
	});

	server.on('close', () => {
		clearInterval(timer);
		close();
	});
	return server;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
	const server = createServer();
	server.listen(config.port, () => {
		log(`gfork-stats listening on :${config.port}`);
		if (!adminEnabled()) log('WARN: ADMIN_TOKEN 未设置，后台不可用');
		if (!config.ingestToken) log('WARN: INGEST_TOKEN 未设置，采集接口不校验来源');
	});
	const shutdown = () => {
		log('shutting down');
		server.close(() => process.exit(0));
		setTimeout(() => process.exit(0), 3000).unref();
	};
	process.on('SIGTERM', shutdown);
	process.on('SIGINT', shutdown);
}
