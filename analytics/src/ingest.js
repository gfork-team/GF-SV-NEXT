/**
 * 采集入口：解压 + 校验 + 归一化。
 *
 * 线上格式刻意做得很小（单字母 code + 数组），再用 gzip 压一层：
 *   { "s": 1, "i": "<cookie id>", "e": [["p","/zh-hans","zh-hans","google.com"]] }
 *
 * 服务端只信任最少的东西：
 * - 国家码取边缘注入的请求头（`x-gf-country`），不查 IP 库；
 * - 设备类型由 UA 粗分（bot / mobile / desktop），不存 UA 原文；
 * - 所有字符串截断 + 去控制字符，路径只保留 pathname。
 */

import zlib from 'node:zlib';
import { config } from './config.js';

// 去掉控制字符（含 \u0000-\u001f），日志/页面路径里出现这些字符属于异常输入
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;
const BOT_RE =
	/bot|crawl|spider|slurp|bingpreview|facebookexternalhit|headless|python-requests|curl\/|wget\/|go-http-client|scrapy/i;
const MOBILE_RE = /mobile|android|iphone|ipod|ipad|harmonyos|windows phone/i;

/** 截断到 n 个字符，顺手去掉控制字符 */
function clean(value, max) {
	if (typeof value !== 'string') return '';
	return value.replace(CONTROL_CHARS, '').trim().slice(0, max);
}

function normalizePath(value) {
	let path = clean(value, 160);
	if (!path.startsWith('/')) return '/';
	// 去掉可能的查询串 / hash（客户端已经去过一次，兜底）
	path = path.split('?')[0].split('#')[0];
	return path || '/';
}

function normalizeLang(value) {
	const lang = clean(value, 16).toLowerCase();
	return /^[a-z]{2}(-[a-z0-9]{2,8})?$/.test(lang) ? lang : '-';
}

function normalizeRef(value) {
	let host = clean(value, 100).toLowerCase();
	if (!host) return '-';
	host = host
		.replace(/^https?:\/\//, '')
		.replace(/^www\./, '')
		.split('/')[0]
		.split(':')[0];
	if (!/^[a-z0-9.-]+$/.test(host) || host.length < 3) return '-';
	return host;
}

function normalizeText(value, max) {
	return clean(value, max).replace(/\s+/g, ' ');
}

/** UA → b / m / d */
export function deviceOf(ua) {
	if (!ua) return '-';
	if (BOT_RE.test(ua)) return 'b';
	if (MOBILE_RE.test(ua)) return 'm';
	return 'd';
}

function countryOf(headers) {
	const raw =
		headers['x-gf-country'] ||
		headers['cf-ipcountry'] ||
		headers['x-country'] ||
		headers['x-vercel-ip-country'] ||
		'';
	const code = String(raw).toUpperCase();
	return /^[A-Z]{2}$/.test(code) ? code : '-';
}

/** gzip 魔数嗅探：sendBeacon 无法带 Content-Encoding，只能看字节 */
function sniff(body) {
	if (body.length > 2 && body[0] === 0x1f && body[1] === 0x8b) return 'gzip';
	return '';
}

function decompress(body, encoding) {
	const kind = encoding || sniff(body);
	if (kind === 'gzip' || kind === 'x-gzip') {
		return zlib.gunzipSync(body, { maxOutputLength: config.maxBodyBytes * 8 });
	}
	if (kind === 'br') {
		return zlib.brotliDecompressSync(body, { maxOutputLength: config.maxBodyBytes * 8 });
	}
	if (kind === 'deflate') {
		return zlib.inflateSync(body, { maxOutputLength: config.maxBodyBytes * 8 });
	}
	return body;
}

/** 解析一批事件；返回 { events, vid } 或抛错（调用方转 4xx） */
export function parsePayload(body, headers) {
	let raw;
	try {
		raw = decompress(body, String(headers['content-encoding'] || '').toLowerCase());
	} catch {
		throw Object.assign(new Error('bad-encoding'), { status: 400 });
	}
	if (raw.length > config.maxBodyBytes * 8) {
		throw Object.assign(new Error('too-large'), { status: 413 });
	}

	let json;
	try {
		json = JSON.parse(raw.toString('utf8'));
	} catch {
		throw Object.assign(new Error('bad-json'), { status: 400 });
	}
	if (!json || typeof json !== 'object' || !Array.isArray(json.e)) {
		throw Object.assign(new Error('bad-shape'), { status: 400 });
	}
	if (json.s !== 1) throw Object.assign(new Error('bad-schema'), { status: 400 });

	const vid = clean(json.i, 64);
	const events = [];
	for (const item of json.e.slice(0, config.maxEvents)) {
		if (!Array.isArray(item) || item.length === 0) continue;
		const code = item[0];
		if (code === 'p') {
			events.push({
				type: 'p',
				path: normalizePath(item[1]),
				lang: normalizeLang(item[2]),
				ref: normalizeRef(item[3])
			});
		} else if (code === 's') {
			const term = normalizeText(item[1], 80);
			if (!term) continue;
			events.push({ type: 's', term, lang: normalizeLang(item[2]) });
		} else if (code === 'e') {
			const message = normalizeText(item[1], 160);
			if (!message) continue;
			events.push({ type: 'e', message });
		}
	}

	const sample = config.sampleRate;
	const kept = sample >= 1 ? events : events.filter(() => Math.random() < sample);
	return {
		vid,
		events: kept,
		ctx: {
			country: countryOf(headers),
			device: deviceOf(headers['user-agent'])
		}
	};
}
