/**
 * 上游请求层：超时 / 重试 / 多源顺序回退 / Location 改写。
 *
 * 与原边缘函数的差异（故意的）：
 * - 不再手写 `Host` 头：Node 的 fetch（undici）禁止覆盖 Host，而原实现里
 *   Host 恒等于 URL 的 host，本来就没必要设。
 * - 每次尝试都有 AbortSignal 超时；原 worker 靠平台限制，本地必须有。
 * - 403 / 429 立即切下一个源（原逻辑），网络错误也切。
 */

import { config } from './config.js';
import { log } from './log.js';
import { processRedirectLocation } from './html.js';

const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

/**
 * 源站健康：某个 host 连不上 / 5xx 之后，冷却一段时间不再尝试。
 *
 * 为什么必须有：兼容页的主源（镜像源站）整站挂掉时是 522/超时，
 * 不冷却的话每个请求都要先白等一次超时，页面直接慢一倍。
 * 冷却只是「跳过」，不是「删除」——到期自动重新试。
 */
const hostHealth = new Map();

export function hostDown(host) {
	const until = hostHealth.get(host);
	return typeof until === 'number' && until > Date.now();
}

export function markHostDown(host, cooldownMs = config.hostCooldownMs) {
	hostHealth.set(host, Date.now() + cooldownMs);
	log.warn('upstream: host marked down', { host, cooldownSec: Math.round(cooldownMs / 1000) });
}

export function markHostUp(host) {
	if (hostHealth.delete(host)) log.info('upstream: host recovered', { host });
}

/** 诊断用：当前被标记为不健康的源站 */
export function hostHealthSnapshot() {
	const now = Date.now();
	const out = [];
	for (const [host, until] of hostHealth) {
		if (until > now) out.push({ host, downForSec: Math.round((until - now) / 1000) });
	}
	return out;
}

/**
 * 手动跟随重定向：每一跳都先改写 Location，最多 5 跳。
 * 这样上游把用户往 greasyfork.org 上带的时候，用户会留在代理里。
 */
export async function fetchWithRedirects(url, init = {}, opts = {}) {
	const { follow = true, rewrite = true, maxHops = 5, timeoutMs = config.upstreamTimeoutMs } = opts;
	const signal = AbortSignal.timeout(timeoutMs);
	let current = url;

	for (let hop = 0; hop < maxHops; hop++) {
		const res = await fetch(current, { ...init, redirect: 'manual', signal });
		if (!follow || !REDIRECT_STATUS.has(res.status)) return res;

		const next = processRedirectLocation(res.headers.get('location'), { mapDomains: rewrite });
		if (!next) return res;
		current = new URL(next, current).toString();
		// 303 / 302 之后的 GET 幂等，方法保持原样即可（本项目只发 GET/HEAD/POST 表单）
	}

	return fetch(current, { ...init, redirect: 'manual', signal });
}

/**
 * 多源顺序回退：`urls` 里逐个试，403/429/网络错误立刻换下一个，
 * 总尝试次数跨所有源（与原 worker 的 `MAX_RETRIES` 语义一致）。
 * 全部失败时抛出带诊断信息的错误。
 */
export async function fetchWithFallback(urls, init = {}, opts = {}) {
	const maxRetries = opts.maxRetries ?? config.maxRetries;
	const errors = [];
	let lastBody = null;
	let lastHeaders = null;

	// 冷却中的源站排到最后：全部冷却时才按原顺序硬试一遍
	const ordered = [...urls].sort((a, b) => Number(hostDown(hostOf(a))) - Number(hostDown(hostOf(b))));

	for (let attempt = 0; attempt <= maxRetries; attempt++) {
		const url = ordered[attempt % ordered.length];
		const host = hostOf(url);

		let res;
		try {
			res = await fetchWithRedirects(url, init, opts);
		} catch (e) {
			errors.push({ host, url, attempt: attempt + 1, error: e?.message || String(e) });
			markHostDown(host);
			continue;
		}

		// 403/429：被限流；5xx：源站挂了。两种都换下一个源。
		if (res.status !== 403 && res.status !== 429 && res.status < 500) {
			markHostUp(host);
			return res;
		}

		try {
			lastBody = await res.text();
			lastHeaders = Object.fromEntries(res.headers.entries());
		} catch {
			/* 读不到就算了，诊断信息不重要到值得打断流程 */
		}
		errors.push({ host, url, attempt: attempt + 1, status: res.status });
		markHostDown(host);
	}

	const error = new Error(`all upstreams exhausted after ${maxRetries + 1} attempts`);
	error.errors = errors;
	error.lastStatus = errors.find((e) => e.status)?.status ?? null;
	error.lastResponseBody = lastBody;
	error.lastResponseHeaders = lastHeaders;
	log.warn('upstream: all failed', {
		attempts: errors.length,
		lastStatus: error.lastStatus,
		first: errors[0]?.error || errors[0]?.status || null,
		firstHost: errors[0]?.host || null
	});
	throw error;
}

function hostOf(url) {
	try {
		return new URL(url).hostname;
	} catch {
		return url;
	}
}

/** 浏览器侧的国家码：本地部署时由反向代理写入 `x-gf-country` */
export function countryOf(headers) {
	const raw =
		headers['x-gf-country'] ||
		headers['cf-ipcountry'] ||
		headers['eo-client-ipcountry'] ||
		headers['x-country'] ||
		'';
	return String(raw).toUpperCase().slice(0, 2);
}

/** 客户端 IP：本地部署时同样由反向代理写入 */
export function clientIpOf(headers) {
	const raw =
		headers['x-gf-client-ip'] ||
		headers['eo-client-ip'] ||
		headers['cf-connecting-ip'] ||
		headers['x-real-ip'] ||
		String(headers['x-forwarded-for'] || '').split(',')[0] ||
		'';
	return String(raw).trim().slice(0, 64) || '127.0.0.1';
}
