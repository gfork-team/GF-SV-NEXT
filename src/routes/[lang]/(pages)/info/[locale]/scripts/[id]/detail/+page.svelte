<script lang="ts">
	import type { Lang } from '$i18n';
	import { t } from '$i18n';
	import ScriptInfoBlock from '$lib/dynamic/blocks/ScriptInfoBlock.svelte';
	import Icon from '$components/ui/Icon.svelte';
	import type { PageData } from './$types';

	/*
	 * 热门脚本详情页（构建期预渲染，需求 15）。
	 *
	 * 页面结构 = 「静态可读摘要」+ 原来的动态区块：
	 * - 摘要部分在 HTML 里就是最终内容（标题 / 描述 / 安装量 / 安装链接），
	 *   搜索引擎与首屏慢网络都能直接读到；
	 * - 动态区块照旧在浏览器里拉最新数据，只覆盖文案，不动结构。
	 */
	let { data }: { data: PageData } = $props();
	let lang: Lang = $derived(data.lang);
	let detail = $derived(data.detail);
	let installText = $derived(t(lang, 'info.detail.install') || 'Install');
</script>

<!--
	<title> / <meta description> 由布局输出（它读 page.data.titleOverride / descOverride）：
	同一个 <head> 里两处写 <title> 时后写的会赢，页面自己再写一遍只会互相覆盖。
-->

{#if detail}
	<!-- 构建期就存在的真实内容：爬虫可见、无 JS 也可读 -->
	<section class="hot-detail" data-script-id={data.id}>
		<h1 class="hot-detail__title">{detail.title}</h1>
		{#if detail.meta.length > 0}
			<ul class="hot-detail__meta">
				{#each detail.meta as item (item)}
					<li>{item}</li>
				{/each}
			</ul>
		{/if}
		{#if detail.description}
			<p class="hot-detail__desc">{detail.description}</p>
		{/if}
		{#if detail.install}
			<p class="hot-detail__install">
				<a
					href="/{lang}/l?path={encodeURIComponent(
						'/' + detail.install.replace('https://update.greasyfork.org/scripts/', '')
					)}"
					rel="nofollow"
					class="ui-btn ui-btn--filled"
				>
					<Icon name="download" size={18} />
					{installText}
				</a>
			</p>
		{/if}
	</section>
{/if}

<ScriptInfoBlock
	{lang}
	locale={data.locale}
	titleOverride={detail?.title ?? ''}
	descOverride={detail?.description ?? ''}
/>

<style>
	.hot-detail {
		max-width: 900px;
		margin: 0 auto;
		padding: 24px var(--md-sys-layout-side-margin) 0;
	}
	.hot-detail__title {
		margin: 0 0 8px;
		font-size: var(--md-sys-typescale-headline-small-size);
		font-weight: 600;
		color: var(--md-sys-color-on-surface);
	}
	.hot-detail__meta {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 14px;
		margin: 0 0 10px;
		padding: 0;
		list-style: none;
		font-size: var(--md-sys-typescale-body-small-size);
		color: var(--md-sys-color-on-surface-variant);
	}
	.hot-detail__desc {
		margin: 0 0 14px;
		font-size: var(--md-sys-typescale-body-medium-size);
		line-height: 1.7;
		color: var(--md-sys-color-on-surface-variant);
	}
	.hot-detail__install {
		margin: 0 0 8px;
	}
</style>
