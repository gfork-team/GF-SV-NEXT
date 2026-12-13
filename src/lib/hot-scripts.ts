/**
 * 热门脚本的构建期数据抓取（需求 15）。
 *
 * 为什么要在构建期做：
 * info 页的内容指派是**路径**（`/info/zh-CN/scripts/407485/detail`），文本来自接口，
 * 爬虫拿不到。把热门脚本的标题、描述、安装量在 `npm run build` 时就抓下来写进 HTML，
 * 这些页面才真的能被索引、也才有资格过 AdSense 的「内容充分」审核。
 *
 * 三条约束：
 * 1. **构建不能因为抓不到而失败**：网络抖动 / 源站挂了都返回 null，页面退化成骨架；
 * 2. 只在 Node 侧调用（`prerender` 的 load），浏览器里不会执行；
 * 3. 抓到的 HTML 片段要剥成纯文本再用 —— 预渲染产物里不放远端 HTML（安全与体积）。
 */

import { siteConfig } from '$config';

export interface HotDetail {
	title: string;
	/** 纯文本摘要（已剥标签、已截断） */
	description: string;
	/** 安装链接（user.js 原始地址） */
	install: string;
	/** 安装量 / 评分等纯文本元信息 */
	meta: string[];
}

const CACHE = new Map<string, HotDetail | null>();

function decodeBase64(input: unknown): string {
	if (typeof input !== 'string' || !input) return '';
	try {
		const raw = atob(input);
		const bytes = new Uint8Array(raw.length);
		for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
		return new TextDecoder('utf-8').decode(bytes);
	} catch {
		return '';
	}
}

/** HTML 片段 → 纯文本（构建期用，只需要粗粒度：去标签、压空白） */
function toText(html: string, max = 320): string {
	const text = html
		.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&amp;/gi, '&')
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>')
		.replace(/&quot;/gi, '"')
		.replace(/\s+/g, ' ')
		.trim();
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * 构建期抓一个详情页。失败返回 null（调用方降级，不抛异常）。
 *
 * 注意：这里直接用 `fetch` 而不是 `core/request.ts` —— request 层是给浏览器用的
 * （带 AbortController 超时、竞速、签名），构建期的 Node 环境不需要也不该复用它，
 * 而且 request.ts 明确禁止在其它地方出现 `fetch(`，此处是唯一例外并按约定注释。
 */
export async function fetchHotDetail(locale: string, id: number): Promise<HotDetail | null> {
	const key = `${locale}:${id}`;
	if (CACHE.has(key)) return CACHE.get(key) ?? null;

	const endpoint = siteConfig.infoApi.primary;
	if (!endpoint) {
		CACHE.set(key, null);
		return null;
	}
	const url = `${endpoint}/${locale}/scripts/${id}/detail.json`;

	try {
		const res = await fetch(url, {
			headers: { Accept: 'application/json' },
			signal: AbortSignal.timeout(8000)
		});
		if (!res.ok) {
			CACHE.set(key, null);
			return null;
		}
		const json = (await res.json()) as {
			title?: string;
			c1?: string;
			c2?: string;
			c3?: string;
			install?: string;
		};
		const headerText = toText(decodeBase64(json.c1));
		const descriptionText = toText(decodeBase64(json.c3)) || headerText;
		const metaText = toText(decodeBase64(json.c2), 200);

		const detail: HotDetail = {
			title: (json.title || '').trim(),
			description: descriptionText,
			install: (json.install || '').trim(),
			meta: metaText.split(/\s*[·|]\s*/).filter(Boolean).slice(0, 6)
		};
		const usable = detail.title || detail.description;
		CACHE.set(key, usable ? detail : null);
		return usable ? detail : null;
	} catch {
		CACHE.set(key, null);
		return null;
	}
}
