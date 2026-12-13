/**
 * /gftls —— 搜索代理（原 search-worker.js）
 *
 * 契约（与边缘版完全一致，前端不需要区分是谁在服务）：
 *   POST /gftls/{ss}   body: application/x-www-form-urlencoded（q=…&page=…）
 *   GET  /gftls?ss=…&q=…
 *   响应：上游 JSON 原文（可能被敏感词过滤），或 `{redirect:true,target_url}`，
 *        或 302 → /404（出错且 ENABLE_302_REDIRECT 语义）。
 *
 * 校验：ss = sha256(秒级时间戳前 8 位)[0..9]，允许 ±1 秒容错。
 */

import crypto from 'node:crypto';
import { config, words } from '../config.js';
import { cached } from '../cache.js';
import { clientIpOf, countryOf, fetchWithFallback } from '../upstream.js';
import { log } from '../log.js';
import { send, sendJson, sendText } from '../http.js';

const SS_RE = /^[a-f0-9]{4,32}$/i;

function sha256Hex(text) {
	return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/** 三候选（当前 / -1 / +1 秒）容错，避免跨秒边界误杀 */
export function validSs(ss) {
	if (!ss || !SS_RE.test(ss)) return false;
	const prefix = Math.floor(Date.now() / 1000).toString().substring(0, 8);
	const base = Number.parseInt(prefix, 10);
	for (const candidate of [base - 1, base, base + 1]) {
		if (sha256Hex(String(candidate)).substring(0, config.ssLength) === ss.toLowerCase()) return true;
	}
	return false;
}

/** 本地词表命中（搜索词维度） */
function hitsWords(text, list) {
	if (!text) return false;
	const lower = text.toLowerCase();
	return list.some((w) => w && lower.includes(String(w).toLowerCase()));
}

/** 本地词表命中（整包 JSON 维度：任一脚本的名字 / 描述 / 作者） */
function scriptsHitWords(script, list) {
	const name = JSON.stringify([
		script?.name ?? '',
		script?.description ?? '',
		script?.additional_info ?? '',
		(script?.users ?? []).map((u) => u?.name ?? '').join(' ')
	]).toLowerCase();
	return list.some((w) => w && name.includes(String(w).toLowerCase()));
}

function emptyEnvelope(term) {
	return {
		model: 'Script',
		term,
		options: {
			fields: ['name^10', 'search_site_names^9', 'description^5', 'author^5', 'additional_info^1'],
			boost_by: ['fan_score'],
			where: { sensitive: false, script_type: 1, available_as_js: true },
			order: { _score: 'desc' },
			page: 1,
			per_page: 100,
			includes: ['localized_attributes', 'users', 'locale', 'license']
		},
		query: [],
		execute: []
	};
}

/**
 * 阿里云内容安全（可选，默认关）：失败开放——第三方挂了不能把搜索也带死。
 */
async function aliyunSensitive(keyword) {
	if (!config.aliyunCheck || !keyword.trim()) return false;
	const url = `${config.aliyunEndpoint}?umidToken=umid-token&sceneId=GroupBuyScene&keyword=${encodeURIComponent(
		keyword
	)}&extendParams=%7B%7D`;
	try {
		const res = await fetch(url, {
			headers: {
				accept: 'application/json, text/plain, */*',
				'user-agent':
					'Mozilla/5.0 (Linux; Android 13; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Mobile Safari/537.36',
				origin: 'https://domain.aliyun.com',
				referer: 'https://domain.aliyun.com/'
			},
			signal: AbortSignal.timeout(3000)
		});
		if (!res.ok) return false;
		const json = await res.json();
		return String(json?.code) === '221';
	} catch (e) {
		log.debug('aliyun check failed', { error: e?.message });
		return false;
	}
}

async function callUpstream(params, ctx) {
	const upstreams = config.searchUpstreams;
	const urls = upstreams.map((u) => `https://${u.host}${u.path}?${params}`);
	const res = await fetchWithFallback(
		urls,
		{
			method: 'GET',
			headers: {
				accept: 'application/json',
				'user-agent': ctx.userAgent,
				'x-real-ip': ctx.ip,
				'x-forwarded-for': ctx.ip,
				'accept-language': 'zh-CN'
			}
		},
		{ timeoutMs: config.upstreamTimeoutMs }
	);
	return res;
}

/** 路由入口 */
export async function handleSearch(req, res, searchParams, { ss }) {
	const origin = String(req.headers.origin || '');
	if (config.ssCheck && !validSs(ss)) {
		log.debug('search: ss rejected', { ss, origin });
		return sendText(req, res, 403, 'SS validation failed');
	}

	// ss 不传给上游
	searchParams.delete('ss');
	const query = (searchParams.get('q') || '').trim();

	const ip = clientIpOf(req.headers);
	const country = countryOf(req.headers);
	const acceptLanguage = String(req.headers['accept-language'] || '').toLowerCase();
	const isChinese =
		acceptLanguage.includes('zh') ||
		config.chineseRegions.includes(country) ||
		!config.blockNonChinese;

	if (!isChinese) {
		return sendJson(
			req,
			res,
			200,
			{
				redirect: true,
				target_url: `https://greasyfork.org/scripts?${searchParams.toString()}`,
				reason: 'Non-Chinese region detected'
			},
			{ 'cache-control': 'public, max-age=3600' }
		);
	}

	if (hitsWords(query, words.blocked)) {
		log.info('search: blocked by local rule', { query: query.slice(0, 40) });
		return sendJson(req, res, 200, emptyEnvelope(query), {
			'cache-control': 'no-cache',
			'x-block-reason': 'local-rule'
		});
	}

	if (await aliyunSensitive(query)) {
		log.info('search: blocked by remote rule', { query: query.slice(0, 40) });
		return sendJson(req, res, 200, emptyEnvelope(query), {
			'cache-control': 'no-cache',
			'x-block-reason': 'remote-api'
		});
	}

	const cacheKey = `search:${searchParams.toString()}`;
	const hit = await cached(cacheKey, async () => {
		const upstreamRes = await callUpstream(searchParams.toString(), {
			ip,
			userAgent: String(req.headers['user-agent'] || 'GForkGateway/1.0')
		});

		if (!upstreamRes.ok) {
			const error = new Error(`upstream HTTP ${upstreamRes.status}`);
			error.status = upstreamRes.status;
			throw error;
		}

		let text = await upstreamRes.text();

		// 整包过滤：命中就把脏行剔掉，而不是整页失败
		if (hitsWords(text, words.blocked)) {
			try {
				const data = JSON.parse(text);
				const isEnvelope = data && Array.isArray(data.query);
				const list = isEnvelope ? data.query : Array.isArray(data) ? data : null;
				if (list) {
					const kept = list.filter((script) => !scriptsHitWords(script, words.blocked));
					const next = isEnvelope ? { ...data, query: kept } : kept;
					text = JSON.stringify(next);
					log.info('search: filtered rows', { before: list.length, after: kept.length });
				}
			} catch {
				text = JSON.stringify([]);
			}
		}

		return {
			body: Buffer.from(text, 'utf8'),
			ttlSec: config.ttl.search,
			meta: { upstream: upstreamRes.url || '' }
		};
	}).catch((e) => {
		log.warn('search: failed', { error: e?.message, status: e?.status });
		return null;
	});

	if (!hit) {
		// 与边缘版一致：出错跳 404，而不是把 5xx 扔给浏览器
		return sendJson(req, res, 503, { error: 'upstream_unavailable' }, { 'cache-control': 'no-store' });
	}

	const upstream = hit.meta?.upstream ? safeHost(hit.meta.upstream) : '';
	return sendRaw(req, res, hit.body, upstream, hit.fromCache);
}

function safeHost(url) {
	try {
		return new URL(url).host;
	} catch {
		return '';
	}
}

function sendRaw(req, res, body, upstream, fromCache) {
	const headers = {
		'content-type': 'application/json; charset=utf-8',
		'cache-control': `public, max-age=${config.ttl.search}`,
		'x-gw-cache': fromCache ? 'hit' : 'miss'
	};
	if (upstream) headers['x-gw-upstream'] = upstream;
	send(req, res, 200, body, headers);
}
