import type { PageLoad } from './$types';

/*
 * 高级搜索表单页已下线 —— lookup 页侧边栏已覆盖同样的筛选能力
 * （排序、语言、安装量/评分/日期、按站点、脚本语言多选）。
 *
 * 需求 14 之后不再用 HTTP 301：静态托管上的 3xx 会丢掉 `?q=` 等查询串，
 * 而且中间这一跳没有广告位。这里保留一条 prerender 的存根页，由 meta refresh
 * + JS 完成跳转（见 `+page.svelte`），旧外链 / 收藏 / 收录都不会 404。
 */
export const prerender = true;

/**
 * 预渲染页面不能读 `url.searchParams`（SvelteKit 会直接报错），
 * 所以静态里只写「无查询串」的目标；查询串由客户端在 `onMount` 里补上。
 */
export const load: PageLoad = ({ params }) => ({
	target: `/${params.lang}/lookup`
});
