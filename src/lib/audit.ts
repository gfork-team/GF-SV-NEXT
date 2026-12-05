/**
 * 站点侧统计客户端（GFork 内置统计，见 `analytics/`）。
 *
 * 省流策略：
 * - 事件用数组 + 单字母 code，字段名只传一次；
 * - 攒批发送，单批最多 20 条，默认 4s 或 pagehide 时冲刷；
 * - ≥256 字节时用 CompressionStream('gzip') 压一次；小包直接明文（压了反而更大）；
 * - 卸载期间用 sendBeacon 明文（不能带 Content-Encoding，服务端收明文没问题）。
 *
 * 身份：第一方 cookie `gf_vid`（1 年、SameSite=Lax），payload 里也带一份，
 * 这样同源（cookie 自动带上）与跨域（服务端读 body）两种部署都能用。
 *
 * 失败静默：统计不可用绝不能影响页面功能。
 */

import { siteConfig } from '$config';

type AuditType = 'pageview' | 'search' | 'error';

interface AuditExtra {
	path?: string;
	lang?: string;
	referrer?: string;
	/** search: 搜索词；error: 错误信息 */
	message?: string;
}

/** 线上格式：["p", path, lang, ref] / ["s", term, lang] / ["e", message] */
type WireEvent = string[];

const COOKIE = 'gf_vid';
const COOKIE_MAX_AGE = 365 * 24 * 3600;
/** 单批上限与服务端 MAX_EVENTS 对齐 */
const MAX_BATCH = 20;
/** 小于这个字节数不压：gzip 头尾开销会让小包变大 */
const COMPRESS_MIN = 256;

const enabled = siteConfig.audit.enabled;
const sampleRate = siteConfig.audit.sample;
const endpoint = siteConfig.audit.collectPath
	? `${siteConfig.audit.endpoint}${siteConfig.audit.collectPath}`
	: siteConfig.audit.endpoint;

let queue: WireEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

function cookieValue(name: string): string {
	const raw = document.cookie.split('; ');
	for (const item of raw) {
		const index = item.indexOf('=');
		if (index > 0 && item.slice(0, index) === name)
			return decodeURIComponent(item.slice(index + 1));
	}
	return '';
}

function randomId(): string {
	const bytes = new Uint8Array(12);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (b) => b.toString(36).padStart(2, '0'))
		.join('')
		.slice(0, 20);
}

/** 读不到就生成并写入第一方 cookie */
function visitorId(): string {
	let id = cookieValue(COOKIE);
	if (id) return id;
	id = randomId();
	const secure = location.protocol === 'https:' ? '; Secure' : '';
	document.cookie = `${COOKIE}=${encodeURIComponent(id)}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
	return id;
}

function referrerHost(): string {
	if (!document.referrer) return '';
	try {
		return new URL(document.referrer).hostname.replace(/^www\./, '').slice(0, 80);
	} catch {
		return '';
	}
}

function pageLang(): string {
	const lang = document.documentElement.lang || '';
	return /^[a-z]{2}(-[a-z0-9]{2,8})?$/i.test(lang) ? lang.toLowerCase() : '';
}

function currentPath(): string {
	return (location.pathname + '').slice(0, 160) || '/';
}

function sampled(): boolean {
	return sampleRate >= 1 || Math.random() < sampleRate;
}

function schedule(): void {
	if (timer) return;
	timer = setTimeout(() => {
		timer = null;
		void flush();
	}, siteConfig.audit.flushMs);
}

function payload(events: WireEvent[], id: string): string {
	return JSON.stringify({ s: 1, i: id, e: events });
}

/** gzip 一包；浏览器不支持或包太小就返回 null（走明文） */
async function gzipped(text: string): Promise<ArrayBuffer | null> {
	if (text.length < COMPRESS_MIN || typeof CompressionStream === 'undefined') return null;
	try {
		const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
		return await new Response(stream).arrayBuffer();
	} catch {
		return null;
	}
}

/** 正常冲刷：优先 gzip，再 fetch(keepalive) */
async function flush(): Promise<void> {
	if (!enabled || queue.length === 0) return;
	if (timer) {
		clearTimeout(timer);
		timer = null;
	}
	const events = queue.splice(0, MAX_BATCH);
	const text = payload(events, visitorId());
	const gz = await gzipped(text);
	try {
		await fetch(endpoint, {
			method: 'POST',
			body: gz ?? text,
			keepalive: true,
			headers: gz
				? { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' }
				: { 'Content-Type': 'application/json' }
		});
	} catch {
		/* 统计失败静默：不影响页面 */
	}
	if (queue.length > 0) schedule();
}

/** 卸载时的同步兜底：sendBeacon + 明文（不发异步压缩，避免页面已卸载） */
function flushOnUnload(): void {
	if (!enabled || queue.length === 0) return;
	const text = payload(queue.splice(0), visitorId());
	if (navigator.sendBeacon) {
		navigator.sendBeacon(endpoint, new Blob([text], { type: 'application/json' }));
		return;
	}
	try {
		void fetch(endpoint, {
			method: 'POST',
			body: text,
			keepalive: true,
			headers: { 'Content-Type': 'application/json' }
		});
	} catch {
		/* 同上 */
	}
}

function listen(): void {
	if (listening || typeof window === 'undefined') return;
	listening = true;
	window.addEventListener('pagehide', flushOnUnload);
	window.addEventListener('beforeunload', flushOnUnload);
}

function push(event: WireEvent): void {
	if (!enabled) return;
	queue.push(event);
	if (queue.length >= MAX_BATCH) void flush();
	else schedule();
}

/** 记录一次 PV / 搜索 / 前端错误；不传 path 时自动用当前路径 */
export function sendAudit(type: AuditType, extra: AuditExtra = {}): void {
	if (!enabled || typeof window === 'undefined') return;
	listen();

	const path = (extra.path || currentPath()).slice(0, 160);
	const lang = (extra.lang || pageLang()).slice(0, 16);
	const ref = (extra.referrer || referrerHost()).slice(0, 80);

	if (type === 'pageview') {
		if (!sampled()) return;
		push(['p', path, lang, ref]);
		return;
	}
	if (type === 'search') {
		const term = (extra.message || '').trim().slice(0, 80);
		if (!term) return;
		push(['s', term, lang]);
		return;
	}
	const message = (extra.message || '').trim().slice(0, 160);
	if (!message) return;
	push(['e', message]);
}

/** 供调试：清空待发队列（不发请求） */
export function resetAuditQueue(): void {
	queue = [];
	if (timer) {
		clearTimeout(timer);
		timer = null;
	}
}
