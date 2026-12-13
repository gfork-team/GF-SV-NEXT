import { i18nConfig } from '$i18n';
import { siteConfig } from '$config';

const STATIC_PAGES = [
	{ path: '', priority: '1.0' },
	{ path: '/download', priority: '0.9' },
	/* 中转页（/s、/l）是广告落地页，noindex 由 head 输出，这里不进 sitemap */
	{ path: '/help', priority: '0.7' },
	{ path: '/about', priority: '0.6' },
	{ path: '/applist', priority: '0.6' },
	{ path: '/installing', priority: '0.6' },
	/* 永久地址页（需求 6）：换线路的人靠它找回来，优先级给高一点 */
	{ path: '/mirrors', priority: '0.8' },
	{ path: '/info', priority: '0.5' },
	{ path: '/tos', priority: '0.4' },
	{ path: '/feedback', priority: '0.4' }
];

/** ISO date string for today (used as lastmod). */
const TODAY = new Date().toISOString().split('T')[0];

export async function GET() {
	const BASE_URL = siteConfig.url;
	let urlEntries = '';

	for (const lang of i18nConfig.supportedLangs) {
		for (const page of STATIC_PAGES) {
			const loc = `${BASE_URL}/${lang}${page.path}`;
			urlEntries += `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>${page.priority}</priority>\n`;

			// hreflang alternates for each URL entry
			for (const altLang of i18nConfig.supportedLangs) {
				const altUrl = `${BASE_URL}/${altLang}${page.path}`;
				urlEntries += `    <xhtml:link rel="alternate" hreflang="${i18nConfig.langNames[altLang]}" href="${altUrl}" />\n`;
			}
			// x-default
			urlEntries += `    <xhtml:link rel="alternate" hreflang="x-default" href="${BASE_URL}/${i18nConfig.defaultLang}${page.path}" />\n`;

			urlEntries += '  </url>\n';
		}

		/*
		 * 热门脚本的详情页（需求 15）：构建期已经预渲染成静态 HTML，
		 * 这里必须进 sitemap —— 否则它们只能靠首页链接被发现。
		 */
		if (siteConfig.hotScripts.enabled) {
			const locale = siteConfig.hotScripts.localeFor(lang);
			for (const id of siteConfig.hotScripts.ids) {
				const loc = `${BASE_URL}/${lang}/info/${locale}/scripts/${id}/detail`;
				urlEntries += `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>\n`;
			}
		}
	}

	const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset
  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
  xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urlEntries}</urlset>`;

	return new Response(sitemap, {
		headers: {
			'Content-Type': 'application/xml',
			'Cache-Control': 'max-age=3600'
		}
	});
}

export const prerender = true;
