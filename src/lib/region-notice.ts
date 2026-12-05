/**
 * 区域提示（需求 21）：lookup 页对美/加访客提示「Greasy Fork 官网可直接访问」。
 *
 * 判定链（失败一律不弹）：
 * 1. Cloudflare `cdn-cgi/trace` 拿 `loc` 国家码（与下载测速共用的出口 IP 端点）；
 * 2. 若国家在 `regionNotice.countries` 内，再查 ASN：「Google 相关 ASN」的访客不弹
 *    （Googlebot / Google 网络的访问者看到的是官网质检路径，不需要这个提示）；
 * 3. 弹过一次就记在 sessionStorage；勾「不再提醒」则写 localStorage 永久关闭。
 *
 * 所有请求都经 `core/request`（全站唯一 fetch 出口）。API 只在需要判定时请求，
 * 不会随页面加载无条件发。模块顶层不访问 window，SSR / prerender 可安全 import。
 */

import { dynamicConfig, siteConfig } from '$config';
import { request } from '$lib/dynamic/core/request';

/** localStorage：勾「不再提醒」后永久跳过 */
const DISMISS_KEY = 'gf-region-tip-dismissed';
/** sessionStorage：本次会话已经弹过（没勾不再提醒也先别再烦） */
const SHOWN_KEY = 'gf-region-tip-shown';
/** sessionStorage：判定结果缓存（国家 + 是否 Google），避免每次进 lookup 都请求 API */
const VERDICT_KEY = 'gf-region-tip-verdict';

const VERDICT_TTL_MS = 30 * 60 * 1000;

export type RegionVerdict = { show: false } | { show: true; country: 'US' | 'CA' };

/** 明确的 Google ASN 列表；组织名里带 Google 的也一并排除 */
const GOOGLE_ASNS = new Set([
	'15169', // Google LLC
	'36040', // Google Fiber
	'19527', // Google Cloud
	'396982', // Google Cloud
	'139070', // Google Cloud
	'19448', // Google (旧)
	'55023' // Google (旧)
]);

function safeGet(storage: 'local' | 'session', key: string): string | null {
	try {
		return (storage === 'local' ? localStorage : sessionStorage).getItem(key);
	} catch {
		return null;
	}
}

function safeSet(storage: 'local' | 'session', key: string, value: string): void {
	try {
		(storage === 'local' ? localStorage : sessionStorage).setItem(key, value);
	} catch {
		// 隐私模式 / 配额满：功能降级为「每次访问都重新判定」，不抛错
	}
}

export function isRegionNoticeDismissed(): boolean {
	return safeGet('local', DISMISS_KEY) === '1';
}

export function dismissRegionNoticeForever(): void {
	safeSet('local', DISMISS_KEY, '1');
}

/** 本次会话是否已经弹过 */
export function wasRegionNoticeShown(): boolean {
	return safeGet('session', SHOWN_KEY) === '1';
}

export function markRegionNoticeShown(): void {
	safeSet('session', SHOWN_KEY, '1');
}

/** trace 响应是 `key=value` 每行一条 */
function traceField(text: string, field: string): string {
	for (const line of text.split('\n')) {
		const index = line.indexOf('=');
		if (index > 0 && line.slice(0, index) === field) return line.slice(index + 1).trim();
	}
	return '';
}

function isGoogleOrg(org: string | undefined): boolean {
	if (!org) return false;
	if (/google/i.test(org)) return true;
	const asn = org.match(/^AS(\d+)/i);
	return asn ? GOOGLE_ASNS.has(asn[1]!) : false;
}

function readVerdictCache(): RegionVerdict | null {
	const raw = safeGet('session', VERDICT_KEY);
	if (!raw) return null;
	try {
		const parsed = JSON.parse(raw) as { show?: boolean; country?: string; at?: number };
		if (typeof parsed.at !== 'number' || Date.now() - parsed.at > VERDICT_TTL_MS) return null;
		if (parsed.show === true && (parsed.country === 'US' || parsed.country === 'CA')) {
			return { show: true, country: parsed.country };
		}
		return { show: false };
	} catch {
		return null;
	}
}

function writeVerdictCache(verdict: RegionVerdict): RegionVerdict {
	safeSet(
		'session',
		VERDICT_KEY,
		JSON.stringify({
			show: verdict.show,
			country: verdict.show ? verdict.country : '',
			at: Date.now()
		})
	);
	return verdict;
}

/** 出门 IP 的国家码；trace 失败时用 ASN 接口自带的 country 兜底 */
async function lookupCountry(): Promise<string> {
	const trace = await request<string>({
		key: 'region:geo',
		url: dynamicConfig.endpoints.ipTrace,
		timeoutMs: dynamicConfig.timeout.ip,
		attempts: 1,
		ttlSec: 0,
		read: async (res) => {
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			return res.text();
		}
	});
	if (trace.ok) {
		const loc = traceField(trace.data, 'loc').toUpperCase();
		if (loc) return loc;
	}
	return '';
}

interface AsnInfo {
	org?: string;
	country?: string;
}

async function lookupAsn(): Promise<AsnInfo | null> {
	const res = await request<AsnInfo>({
		key: 'region:asn',
		url: dynamicConfig.endpoints.asnLookup,
		timeoutMs: dynamicConfig.timeout.asn,
		attempts: 1,
		ttlSec: 0
	});
	return res.ok ? res.data : null;
}

/**
 * 判定是否给当前访客弹区域提示。
 * 只有「国家命中 + 非 Google 相关 ASN」才返回 show:true；任何失败都 show:false。
 */
export async function detectRegionAccess(): Promise<RegionVerdict> {
	const cached = readVerdictCache();
	if (cached) return cached;

	const countries = siteConfig.regionNotice.countries;

	let info: AsnInfo | null = null;
	let country = await lookupCountry();
	if (!country) {
		// trace 被打断 / CORS 失败时，用 ASN 接口的 country 字段兜底
		info = await lookupAsn();
		country = (info?.country ?? '').toUpperCase();
	}
	// 文案只有 US / CA 两份（region.us / region.ca），其他国家即使配置里写了也不弹
	if (!supportedCountry(country) || !countries.includes(country)) {
		return writeVerdictCache({ show: false });
	}

	info ??= await lookupAsn();
	if (!info || isGoogleOrg(info.org)) return writeVerdictCache({ show: false });

	return writeVerdictCache({ show: true, country });
}

function supportedCountry(value: string): value is 'US' | 'CA' {
	return value === 'US' || value === 'CA';
}
