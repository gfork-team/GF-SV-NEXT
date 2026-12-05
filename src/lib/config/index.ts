import cfg from './config.json';
import { cdnEnabled, cdnStatic } from '$lib/cdn-toggle';
import { dynamicConfig } from './dynamic';

export { dynamicConfig };

const _urlRewriteRules = cfg.urlRewriteRules.map((r) => ({
	from: new RegExp(r.from),
	to: r.to
}));

export const siteConfig = {
	name: cfg.site.name,
	tagline: cfg.site.tagline,
	description: cfg.site.description as Record<string, string>,
	keywords: cfg.site.keywords,
	url: cfg.site.url,
	defaultColorScheme: cfg.site.defaultColorScheme || 'teal',
	favicon: cfg.favicon,
	cdn: {
		get enabled() {
			return cdnEnabled;
		},
		static: cdnStatic,
		siteProxy: cfg.cdn.siteProxy,
		adsenseScript: cfg.cdn.adsenseScript
	},
	downloadNodes: cfg.downloadNodes,
	download: cfg.download,
	lookupNodes: cfg.lookupNodes as {
		primary: { id: string; endpoint: string; method: 'GET' | 'POST' }[];
		backup: { id: string; endpoint: string; method: 'GET' | 'POST' }[];
	},
	lookupSignature: cfg.lookupSignature as {
		mode: 'none' | 'sha256Timestamp' | 'saltedSha256';
		ssLength: number;
	},
	infoApi: cfg.infoApi,
	/**
	 * 区域提示弹窗（需求 21）：美/加访客在 lookup 页提示「Greasy Fork 官网可直接访问」。
	 * `enabled: false` 可整块下线；国家码与官网地址都在 config.json 里改。
	 */
	regionNotice: {
		get enabled() {
			return cfg.regionNotice?.enabled === true;
		},
		get officialUrl() {
			return cfg.regionNotice?.officialUrl || 'https://greasyfork.org/';
		},
		get countries() {
			return (cfg.regionNotice?.countries || ['US', 'CA']).map((c) => c.toUpperCase());
		}
	},
	adsense: cfg.adsense,
	sponsor: cfg.sponsor,
	seo: cfg.seo,
	contactEmail: {
		get cipher() {
			return cfg.site.contactEmailCipher || '';
		},
		get key() {
			return cfg.site.contactEmailKey || '';
		}
	},
	footer: cfg.footer,
	github: cfg.github,
	links: cfg.links,
	/**
	 * 内置统计（analytics/）：
	 * - `endpoint` 为空 = 同源 `/api/collect`（ESA 边缘函数路由到 Docker）；
	 * - 跨域部署时填统计服务的 origin，采集走 CORS；
	 * - `sample` 是客户端采样（0–1），服务端还有一层 `SAMPLE_RATE`。
	 */
	audit: {
		get enabled() {
			return cfg.audit?.enabled === true;
		},
		get endpoint() {
			return (cfg.audit?.endpoint || '').replace(/\/+$/, '');
		},
		get collectPath() {
			return cfg.audit?.collectPath || '/api/collect';
		},
		get sample() {
			const value = Number(cfg.audit?.sample);
			if (!Number.isFinite(value)) return 1;
			return Math.min(1, Math.max(0, value));
		},
		get flushMs() {
			const value = Number(cfg.audit?.flushMs);
			if (!Number.isFinite(value)) return 4000;
			return Math.min(30_000, Math.max(500, value));
		}
	},
	announce: {
		get enabled() {
			return cfg.announce.enabled === true;
		},
		get type() {
			return cfg.announce.type || 'info';
		},
		get message() {
			return cfg.announce.message || {};
		}
	},
	redirects: cfg.redirects,
	/**
	 * 首页「镜像状态」胶囊（/ping 探活）。
	 * 该探活需要 Cloudflare Worker 侧实现 /ping；未部署时会一直显示"状态未知"，
	 * 所以默认关闭。部署后把 enabled 改回 true 即可，不用改代码。
	 */
	mirrorStatus: {
		get enabled() {
			return cfg.mirrorStatus?.enabled === true;
		}
	},
	search: {
		get siteFilterEnabled() {
			return cfg.search.siteFilterEnabled === true;
		}
	},
	urlRewriteRules: _urlRewriteRules
};

export type { Lang } from '$i18n';

export function siteUrl(path: string): string {
	return `${siteConfig.url.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

export function siteProxyUrl(): string {
	return siteConfig.cdn.enabled ? siteConfig.cdn.siteProxy : '';
}

export function ogImageUrl(): string {
	return siteUrl(siteConfig.seo.defaultOgImage);
}

export function shouldShowAds(lang: string): boolean {
	if (!siteConfig.adsense.enabled) return false;
	const allowed = siteConfig.adsense.allowedLangs as string[];
	if (allowed.length === 0) return true;
	return allowed.includes(lang);
}

/**
 * AdSense 主脚本地址。
 * layout / 错误页 / 根路由 /s、/l 都从这里取，避免同一段兜底链抄四份。
 */
export function adsenseScriptUrl(): string {
	return siteConfig.adsense.script || siteConfig.cdn.adsenseScript;
}

/** 某个广告位类型对应的广告单元 id（空串表示该位置不投放） */
export function adsenseSlot(type: string): string {
	const slots = siteConfig.adsense.slots as Record<string, string | undefined>;
	return slots[type] ?? '';
}

export function getDownloadDomains(): string[] {
	const arr = [...siteConfig.downloadNodes];
	for (let i = arr.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[arr[i], arr[j]] = [arr[j]!, arr[i]!];
	}
	return arr;
}

export function getPrimaryLookupNodes() {
	return [...siteConfig.lookupNodes.primary];
}

export function getBackupLookupNodes() {
	return [...siteConfig.lookupNodes.backup];
}
