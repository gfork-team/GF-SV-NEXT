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
	/**
	 * 自建网关（见 `gateway/`）：R5C 与 VPS 跑同一份镜像。
	 * 前端拿到的是「网关节点 → 边缘节点」的完整候选链，
	 * 由 `dynamic/core/request.ts` 做智能路由（竞速 / 顺序回退 / 健康冷却）。
	 */
	apiGateways: {
		get enabled() {
			return cfg.apiGateways?.enabled === true;
		},
		get demoteMs() {
			const value = Number(cfg.apiGateways?.demoteMs);
			return Number.isFinite(value) && value > 0 ? Math.min(3_600_000, value) : 120_000;
		},
		get order() {
			return cfg.apiGateways?.order === 'append' ? 'append' : 'prepend';
		}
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
	/** 中转页（/s、/l）的关键词外链：链接文字就是关键词，指向 Bing 搜索 */
	redirectKeywordLinks: {
		get enabled() {
			return cfg.redirectPages?.keywordLinks?.enabled === true;
		},
		get engine() {
			return cfg.redirectPages?.keywordLinks?.engine || 'https://www.bing.com/search?q=';
		},
		get engineName() {
			return cfg.redirectPages?.keywordLinks?.engineName || 'Bing';
		},
		get querySuffix() {
			return cfg.redirectPages?.keywordLinks?.querySuffix || '';
		},
		get groups() {
			return (cfg.redirectPages?.keywordLinks?.groups ?? []) as {
				title: string;
				keywords: string[];
			}[];
		}
	},
	/** 页脚「友情链接」：搜索引擎 + 本站关键词 */
	footerSearch: {
		get enabled() {
			return cfg.footerSearch?.enabled === true;
		},
		get engines() {
			return (cfg.footerSearch?.engines ?? []) as { name: string; url: string }[];
		},
		get queries() {
			return (cfg.footerSearch?.queries ?? []) as string[];
		}
	},
	/** 永久地址（页脚与 /mirrors 页共用） */
	permanentAddresses: (cfg.permanentAddresses ?? []) as {
		label: string;
		url: string;
		primary?: boolean;
	}[],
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
	/**
	 * 热门脚本（需求 15）：构建期把这些 id 的 info 页预渲染成静态 HTML。
	 * 预渲染时会在 Node 侧真取一次 `/gfinfo/.../detail.json`，把标题与正文摘要
	 * 写进 HTML —— 这是 info 页唯一能拿到「真实内容」的机会（运行时内容在路径里，
	 * 爬虫不会执行 JS）。
	 */
	hotScripts: {
		get enabled() {
			return cfg.hotScripts?.enabled === true;
		},
		get ids() {
			return (cfg.hotScripts?.ids ?? []).map((id) => Number(id)).filter((id) => id > 0);
		},
		localeFor(lang: string): string {
			const map = (cfg.hotScripts?.localeFor ?? {}) as Record<string, string>;
			return map[lang] || map['en'] || 'en';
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

/** 网关在某个角色下的原始定义（来自 config.json） */
type GatewayDef = {
	id: string;
	base: string;
	method?: 'GET' | 'POST';
	/** false = 停用（占位域名、尚未部署的机器） */
	enabled?: boolean;
	/** lan = 只在页面本身不是 https 时才尝试（内网 / 本机预览） */
	scope?: 'public' | 'lan';
};

function rawGateways(role: 'lookup' | 'info'): GatewayDef[] {
	const roles = cfg.apiGateways?.roles as Record<string, GatewayDef[] | undefined> | undefined;
	return roles?.[role] ?? [];
}

/**
 * 该网关在当前页面环境下能不能用：
 * - https 页面里发 http 请求属于混合内容，浏览器会直接拦掉 —— 于是干脆不列出来；
 * - base 为空 / 非法也不列。
 * 这一层判断放在构建期与运行期都能跑（不碰 window 时按「可用」处理）。
 */
function gatewayUsable(gateway: GatewayDef): boolean {
	if (!gateway.base) return false;
	// 显式停用（例如还没部署的 VPS 占位域名）：直接不列出来，别让它拖一次超时
	if (gateway.enabled === false) return false;
	if (typeof window === 'undefined') return true;

	const pageHttps = window.location.protocol === 'https:';
	// https 页面里发 http 请求 = 混合内容，浏览器直接拦，一律不列
	if (pageHttps && !gateway.base.startsWith('https://')) return false;

	// scope=lan：只在「页面不是 https」或「页面本身就是内网/本机」时才用
	if (gateway.scope === 'lan') {
		if (!pageHttps) return true;
		const host = window.location.hostname;
		const isPrivate =
			host === 'localhost' ||
			host === '127.0.0.1' ||
			/^10\./.test(host) ||
			/^192\.168\./.test(host) ||
			/^172\.(1[6-9]|2\d|3[01])\./.test(host);
		return isPrivate;
	}

	return true;
}

/**
 * 角色 → 网关节点列表，结构刻意与 `lookupNodes` 一致，
 * 这样 lookup 的竞速 / 回退逻辑不需要知道「网关」和「边缘节点」的区别。
 */
export function getGatewayNodes(role: 'lookup' | 'info'): {
	id: string;
	endpoint: string;
	method: 'GET' | 'POST';
	kind: 'gateway';
}[] {
	if (!siteConfig.apiGateways.enabled) return [];
	return rawGateways(role)
		.filter((gateway) => gateway && gatewayUsable(gateway))
		.map((gateway) => ({
			id: gateway.id,
			endpoint: `${gateway.base.replace(/\/+$/, '')}${role === 'lookup' ? '/gftls' : '/gfinfo'}`,
			method: (gateway.method ?? (role === 'lookup' ? 'POST' : 'GET')) as 'GET' | 'POST',
			kind: 'gateway' as const
		}));
}
