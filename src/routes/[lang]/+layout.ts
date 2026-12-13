import { i18nConfig, type Lang } from '$i18n';
import { shouldShowAds } from '$config';
import type { LayoutLoad } from './$types';

/*
 * 语言与广告开关的布局数据。
 *
 * **必须是通用 load（`+layout.ts`），不能用 `+layout.server.ts`。**
 *
 * 静态托管 + SPA fallback（`200.html`）下，服务端 load 只在构建期存在：
 * 打开一个「没被预渲染」的 info 路径（例如 `/zh-hans/info/zh-CN/scripts/123/feedback`）时，
 * 垫在下面的是 200.html，客户端路由需要重新取这份布局数据 —— 而服务端已经不在了。
 * 拿不到 `data` → 布局抛错 → 整页空白（无报错、无标题，等于死页）。
 *
 * 通用 load 在浏览器里直接执行，只依赖 `params` 与静态配置，因此任意深层路径都能渲染。
 */

export const prerender = true;

export const load: LayoutLoad = ({ params }) => {
	const lang = (params.lang as Lang) || i18nConfig.defaultLang;
	return { lang, showAds: shouldShowAds(lang) };
};
