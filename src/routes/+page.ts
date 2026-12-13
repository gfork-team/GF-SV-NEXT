import { i18nConfig } from '$i18n';
import type { PageLoad } from './$types';

/*
 * 根路径 `/`：跳转到默认语言首页。
 *
 * **不能用 HTTP 301/308。** 原因有两个，第二个是致命的：
 *
 * 1. 需求 14：本站所有跳转统一用 meta refresh + JS，3xx 会丢掉查询串；
 * 2. `adapter-static` 的兜底页（`fallback: '200.html'`）就是渲染 `/` 的产物。
 *    根路由做 3xx 时，兜底页渲染出来的是「重定向存根」，不是应用外壳 ——
 *    于是所有「没被预渲染」的深层路径（例如 `/zh-hans/info/zh-CN/scripts/123/feedback`）
 *    拿到 200.html 后会**整页空白**：JS 起来了，但页面组件永远不会挂载。
 *    改成正常渲染之后，200.html 才是真正能水合的 SPA 外壳。
 */

export const prerender = true;

export const load: PageLoad = () => ({
	/** 目标语言首页（同时满足 PageData 里对 lang 的类型要求） */
	lang: i18nConfig.defaultLang,
	target: `/${i18nConfig.defaultLang}`
});
