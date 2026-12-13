<script lang="ts">
	import { onMount } from 'svelte';
	import { i18nConfig } from '$i18n';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	/** 用 getter 读取，避免 `state_referenced_locally`（捕获初始值）告警 */
	const target = $derived(data.target);

	onMount(() => {
		// 保留查询串（例如 /?q=github 这种被误发的链接）
		const qs = window.location.search;
		window.location.replace(qs ? `${target}${qs}` : target);
	});
</script>

<svelte:head>
	<title>GFork Proxy</title>
	<meta name="robots" content="noindex, follow" />
	<meta http-equiv="refresh" content="0;url={target}" />
</svelte:head>

<!--
	根路径只是跳板。这一页同时是 `200.html` 兜底页的渲染产物，
	所以**必须是一个正常页面**（有 body、有水合标记），不能是 3xx 存根，
	否则从它水合出来的 SPA 永远渲染不出深层路由。
-->
<main
	style="display:flex;min-height:60vh;align-items:center;justify-content:center;flex-direction:column;gap:12px;font-size:14px"
>
	<p style="margin:0">正在进入 {i18nConfig.defaultLang === 'zh-hans' ? '简体中文' : i18nConfig.defaultLang} 首页…</p>
	<p style="margin:0"><a href={target}>如果没有自动跳转，请点这里</a></p>
</main>
