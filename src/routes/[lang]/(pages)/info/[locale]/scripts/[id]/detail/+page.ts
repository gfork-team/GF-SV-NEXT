import type { EntryGenerator, PageLoad } from './$types';
import { i18nConfig } from '$i18n';
import { siteConfig } from '$config';
import { fetchHotDetail } from '$lib/hot-scripts';

/*
 * 热门脚本的详情页（需求 15）：**构建期预渲染**。
 *
 * - `entries()` 把 config.json → hotScripts.ids × 站点语言展开成具体路径，
 *   于是 `npm run build` 会产出真正的 HTML 文件（带标题、摘要、安装量），
 *   而不是靠 SPA fallback 临时渲染的空壳。
 * - `load()` 在 Node 侧取一次详情，取不到就返回 `detail: null`（页面退化成骨架），
 *   **绝不让构建失败**。
 *
 * 非热门脚本仍然走 catch-all（`info/[...rest]`），恒 200 + 运行时取数。
 */
export const prerender = true;

export const entries: EntryGenerator = () => {
	if (!siteConfig.hotScripts.enabled) return [];
	const out: { lang: string; locale: string; id: string }[] = [];
	for (const lang of i18nConfig.supportedLangs) {
		const locale = siteConfig.hotScripts.localeFor(lang);
		for (const id of siteConfig.hotScripts.ids) {
			out.push({ lang, locale, id: String(id) });
		}
	}
	return out;
};

export const load: PageLoad = async ({ params }) => {
	const id = Number(params.id) || 0;
	const locale = params.locale || siteConfig.hotScripts.localeFor(params.lang);
	const detail = id > 0 ? await fetchHotDetail(locale, id) : null;
	return {
		locale,
		id,
		detail,
		rest: `${locale}/scripts/${id}/detail`,
		/*
		 * 布局通过 page.data 上的这两个字段覆盖 <title>/<meta description>：
		 * 构建期就已经知道真实标题，没理由让 SEO 用的是通用标题。
		 */
		titleOverride: detail?.title ? `${detail.title} - ${siteConfig.name}` : '',
		descOverride: detail?.description ? detail.description.slice(0, 155) : ''
	};
};
