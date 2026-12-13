/**
 * /gfinfo —— 详情 / 反馈 / 讨论 / 作者页代理（原 info-worker.js）
 *
 * 契约（不变）：
 *   /gfinfo/{locale}/scripts/{id}/detail.json
 *   /gfinfo/{locale}/scripts/{id}/feedback.json?page=N
 *   /gfinfo/{locale}/ugc/{category}/{id}.json?page=N
 *   /gfinfo/{locale}/users/{user-id-and-name}.json
 *
 * 返回 Base64 包装的 HTML 片段（c1/c2/c3…），由前端 DOMPurify 消毒后注入。
 * 与边缘版的差异：这里把「上游 403/429」当成可回退错误（多源顺序切换），
 * 并且缓存键带 page，避免翻页串味。
 */

import { config, words } from '../config.js';
import { cached } from '../cache.js';
import { clientIpOf, fetchWithFallback } from '../upstream.js';
import { log } from '../log.js';
import { sendJson } from '../http.js';
import {
	base64Encode,
	extractAdditionalInfo,
	extractComments,
	extractHeader,
	extractInstallLink,
	extractPagination,
	extractScriptDiscussionList,
	extractScriptMeta,
	extractTitle,
	replaceWords,
	replaceWordsInObject
} from '../html.js';

const SCRIPTS_RE = /^\/gfinfo\/([a-z]{2}(?:-[A-Z]{2})?)\/scripts\/(\d+)\/(detail|feedback)\.json$/;
const UGC_RE = /^\/gfinfo\/([a-z]{2}(?:-[A-Z]{2})?)\/ugc\/([^/]+)\/(\d+)\.json$/;
const USERS_RE = /^\/gfinfo\/([a-z]{2}(?:-[A-Z]{2})?)\/users\/(.+)\.json$/;

const EXPECTED = [
	'/gfinfo/{locale}/scripts/{id}/detail.json',
	'/gfinfo/{locale}/scripts/{id}/feedback.json',
	'/gfinfo/{locale}/ugc/{category}/{id}.json',
	'/gfinfo/{locale}/users/{user-id-and-name}.json'
];

function extractDetail(html) {
	return {
		title: replaceWords(extractTitle(html), words.content),
		install: extractInstallLink(html),
		c1: base64Encode(replaceWords(extractHeader(html), words.content)),
		c2: base64Encode(replaceWords(extractScriptMeta(html), words.content)),
		c3: base64Encode(replaceWords(extractAdditionalInfo(html), words.content))
	};
}

function extractFeedback(html) {
	const pagination = extractPagination(html);
	return {
		title: replaceWords(extractTitle(html), words.content),
		c1: base64Encode(replaceWords(extractScriptDiscussionList(html), words.content)),
		page: pagination.currentPage,
		totalPages: pagination.totalPages
	};
}

function extractUgc(html) {
	const comments = extractComments(html);
	const pagination = extractPagination(html);
	const result = {
		title: replaceWords(extractTitle(html), words.content),
		commentCount: comments.length,
		page: pagination.currentPage,
		totalPages: pagination.totalPages
	};
	comments.forEach((comment, i) => {
		result[`c${i + 1}`] = base64Encode(replaceWords(comment, words.content));
	});
	return result;
}

export async function handleInfo(req, res, url) {
	const pathname = url.pathname;
	const scriptsMatch = pathname.match(SCRIPTS_RE);
	const ugcMatch = pathname.match(UGC_RE);
	const usersMatch = pathname.match(USERS_RE);

	if (!scriptsMatch && !ugcMatch && !usersMatch) {
		return sendJson(
			req,
			res,
			400,
			{ error: 'Invalid URL format', expected: EXPECTED },
			{ 'cache-control': 'no-store' }
		);
	}

	let kind;
	let locale;
	let upstreamPaths;

	if (scriptsMatch) {
		locale = scriptsMatch[1];
		const scriptId = scriptsMatch[2];
		kind = scriptsMatch[3];
		upstreamPaths = [
			kind === 'detail' ? `/${locale}/scripts/${scriptId}` : `/${locale}/scripts/${scriptId}/feedback`
		];
	} else if (usersMatch) {
		locale = usersMatch[1];
		kind = 'users';
		upstreamPaths = [`/${locale}/users/${usersMatch[2]}.json`];
	} else {
		locale = ugcMatch[1];
		kind = 'ugc';
		upstreamPaths = [`/${locale}/discussions/${ugcMatch[2]}/${ugcMatch[3]}`];
	}

	const page = url.searchParams.get('page');
	const qs = page ? `?page=${encodeURIComponent(page)}` : '';

	// 作者页只有一个来源（官方 API），其余走镜像源站
	const hosts = kind === 'users' ? [config.usersApiHost] : config.infoHosts;
	const targets = [];
	for (const path of upstreamPaths) {
		for (const host of hosts) targets.push(`https://${host}${path}${qs}`);
	}

	const cacheKey = `info:${kind}:${locale}:${pathname}:${page || '1'}`;
	/** 记录最近一次上游失败的状态码，用于区分 404 与 502 */
	let lastError = null;
	const hit = await cached(cacheKey, async () => {
		const upstreamRes = await fetchWithFallback(
			targets,
			{
				method: 'GET',
				headers: {
					accept: 'text/html',
					'accept-language': 'zh-CN',
					'user-agent': String(req.headers['user-agent'] || 'GForkGateway/1.0'),
					'x-real-ip': clientIpOf(req.headers),
					'x-forwarded-for': clientIpOf(req.headers)
				}
			},
			{ timeoutMs: config.upstreamTimeoutMs }
		);

		if (!upstreamRes.ok) {
			const error = new Error(`upstream HTTP ${upstreamRes.status}`);
			error.status = upstreamRes.status;
			throw error;
		}

		let payload;
		if (kind === 'users') {
			const json = await upstreamRes.json().catch(() => null);
			if (!json) throw Object.assign(new Error('upstream-json-invalid'), { status: 502 });
			payload = replaceWordsInObject(json, words.content);
		} else {
			const html = await upstreamRes.text();
			payload =
				kind === 'detail' ? extractDetail(html) : kind === 'feedback' ? extractFeedback(html) : extractUgc(html);
		}

		return {
			body: Buffer.from(JSON.stringify(payload, null, 2), 'utf8'),
			ttlSec: config.ttl.info,
			meta: { upstream: upstreamRes.url || '' }
		};
	}).catch((e) => {
		lastError = e;
		log.warn('info: failed', { kind, path: pathname, error: e?.message, status: e?.status });
		return null;
	});

	if (!hit) {
		/*
		 * 404 / 410 要原样往上抛，不能一律 502：
		 * 前端靠状态码区分「这个脚本不存在」（→ meta 跳 /404.html）
		 * 和「服务暂时挂了」（→ 显示错误态 + 重试按钮）。
		 * 把 404 变成 502 会让所有不存在的脚本都停在空壳页上。
		 */
		const status = lastError?.status === 404 || lastError?.status === 410 ? lastError.status : 502;
		return sendJson(
			req,
			res,
			status,
			status === 404 ? { error: 'not_found' } : { error: 'upstream_unavailable' },
			{ 'cache-control': 'no-store' }
		);
	}

	return sendJson(req, res, 200, hit.body.toString('utf8'), {
		'cache-control': `public, max-age=${config.ttl.info}`,
		'x-gw-cache': hit.fromCache ? 'hit' : 'miss'
	});
}
