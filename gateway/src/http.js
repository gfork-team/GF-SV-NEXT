/**
 * HTTP 小工具：CORS / 请求体读取 / JSON 与文本响应 / gzip。
 *
 * 站点的三条铁律在这里落地：
 * - 预检 OPTIONS 一律 204，不落上游；
 * - CORS 默认 `*`（与原边缘函数一致），需要凭据时按 Origin 回显；
 * - 小于 1KB 的响不压缩（gzip 头尾比内容还大）。
 */

import zlib from 'node:zlib';
import { config } from './config.js';

const GZIP_MIN = 1024;

/** `*` 或白名单：白名单模式下回显 Origin 并带上 Vary */
export function corsHeaders(req) {
	const origin = String(req.headers.origin || '');
	const list = config.allowOrigins;
	const wildcard = list.includes('*');
	const allowed = wildcard || (origin && list.includes(origin));

	const headers = {
		'access-control-allow-origin': wildcard ? '*' : allowed ? origin : 'null',
		'access-control-allow-methods': 'GET, POST, HEAD, OPTIONS',
		'access-control-allow-headers': '*',
		'access-control-expose-headers': 'X-GW-Cache, X-GW-Upstream, X-GW-Node',
		'x-gw-node': config.mode
	};
	if (!wildcard) headers.vary = 'Origin, Accept-Encoding';
	return headers;
}

export function acceptsGzip(req) {
	return /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
}

/** Buffer | string → 响应体；必要时 gzip */
export function send(req, res, status, body, headers = {}) {
	let payload = Buffer.isBuffer(body) ? body : Buffer.from(String(body ?? ''), 'utf8');
	const out = { ...corsHeaders(req), ...headers };

	if (payload.length >= GZIP_MIN && acceptsGzip(req) && !out['content-encoding']) {
		payload = zlib.gzipSync(payload, { level: 6 });
		out['content-encoding'] = 'gzip';
		out.vary = out.vary ? `${out.vary}, Accept-Encoding` : 'Accept-Encoding';
	}

	out['content-length'] = String(payload.length);
	res.writeHead(status, out);
	res.end(req.method === 'HEAD' ? undefined : payload);
}

export function sendJson(req, res, status, value, headers = {}) {
	const body = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
	send(req, res, status, body, {
		'content-type': 'application/json; charset=utf-8',
		...headers
	});
}

export function sendText(req, res, status, text, headers = {}) {
	send(req, res, status, text, {
		'content-type': 'text/plain; charset=utf-8',
		...headers
	});
}

export function redirect(req, res, location, status = 302, headers = {}) {
	res.writeHead(status, { ...corsHeaders(req), location, ...headers });
	res.end();
}

/** 读请求体（带上限）：超限直接 413，由调用方 catch */
export async function readBody(req, limit = config.maxBodyBytes) {
	const chunks = [];
	let size = 0;
	for await (const chunk of req) {
		size += chunk.length;
		if (size > limit) {
			const error = new Error('body-too-large');
			error.status = 413;
			throw error;
		}
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

export function preflight(req, res) {
	res.writeHead(204, { ...corsHeaders(req), 'access-control-max-age': '600' });
	res.end();
}
