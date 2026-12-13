<script lang="ts">
	import { onMount } from 'svelte';
	import { t, type Lang } from '$i18n';
	import type { PageData } from './$types';

	/*
	 * `/search` 的下线存根（需求 14：全站跳转统一 meta + JS）。
	 *
	 * 构建期就知道目标地址（`data.target` 来自 load，预渲染时是 `/{lang}/lookup`），
	 * 所以静态 HTML 里直接写一条 `<meta http-equiv="refresh">`：
	 * 禁用 JS 也能跳，爬虫立刻拿到 301 等价的语义（rel=canonical 另行声明）。
	 * 水合后再用 `location.replace()` 提前一跳，用户几乎看不到这个中间页。
	 */
	let { data }: { data: PageData } = $props();
	let lang: Lang = $derived(data.lang);

	onMount(() => {
		// 保留查询串：静态存根里的 target 不含 ?q=，运行时重新算一次
		const qs = window.location.search;
		location.replace(qs ? `${data.target}${data.target.includes('?') ? '&' : '?'}${qs.slice(1)}` : data.target);
	});
</script>

<svelte:head>
	<title>{t(lang, 'meta.search_title') || t(lang, 'meta.lookup_title')}</title>
	<meta name="robots" content="noindex, follow" />
	<link rel="canonical" href="/{lang}/lookup" />
	<meta http-equiv="refresh" content="0;url={data.target}" />
</svelte:head>

<div class="stub">
	<p>{t(lang, 'redirect.loading')}</p>
	<p><a href={data.target}>{t(lang, 'redirect.skip')}</a></p>
</div>

<style>
	.stub {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 12px;
		min-height: 60vh;
		font-size: var(--md-sys-typescale-body-medium-size);
		color: var(--md-sys-color-on-surface-variant);
	}
	a {
		color: var(--md-sys-color-primary);
	}
</style>
