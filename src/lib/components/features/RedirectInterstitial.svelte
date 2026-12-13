<!--
  中转页（`/{lang}/s`、`/{lang}/l`、根 `/s`、根 `/l`）
  ------------------------------------------------------------------
  一件事：数秒后把访客送到真正的内容页（搜索结果 / 下载页），中间这一两秒
  用来展示广告、并把关键词外链摊给爬虫。

  跳转方式是「meta refresh + JS」双保险（需求 14）：
  - `CountdownBlock` 传 `metaRefresh` → 运行期维护一条 `<meta http-equiv="refresh">`；
  - 同一时刻用 `location.assign()` 主动跳；
  - 两者都失败时页面上的按钮兜底（`skip`）。
  绝不使用 HTTP 3xx：静态托管上 3xx 会丢弃 `?qs`，而且拿不到这一两秒的广告位。

  广告位比旧版多：顶部横幅（horizontal）、正文两侧内容流（auto ×2）、
  底部相关内容（autorelaxed）、信息流（fluid）。每个位置都独立 push，
  槽位不够时 Google 自己会回 unfilled，组件会塌缩，不会留白坑。
-->
<script lang="ts">
	import { t, type Lang } from '$i18n';
	import { siteConfig } from '$config';
	import { onMount } from 'svelte';
	import { ensureAdSdk, initAdState } from '$lib/ad-state.svelte';
	import { adsenseScriptUrl } from '$config';
	import Ad from '$components/features/Ad.svelte';
	import Icon from '$components/ui/Icon.svelte';
	import KeywordLinks from '$components/features/KeywordLinks.svelte';
	import CountdownBlock from '$lib/dynamic/blocks/CountdownBlock.svelte';
	import { SEARCH_REDIRECT_DEFAULTS, DOWNLOAD_REDIRECT_DEFAULTS } from '$lib/content-defaults';

	let {
		lang,
		delaySec,
		buildUrl,
		showAds = false,
		kind = 'search',
		metaRefresh = true
	}: {
		lang: Lang;
		delaySec: number;
		buildUrl: (lang: Lang) => string;
		showAds?: boolean;
		/** search = /s（跳搜索结果）；download = /l（跳下载加速） */
		kind?: 'search' | 'download';
		/** 是否维护 meta refresh 兜底（默认开；根路由 /s、/l 也走这里） */
		metaRefresh?: boolean;
	} = $props();

	const skipText = $derived(t(lang, 'redirect.skip'));
	const defaults = $derived(
		kind === 'download' ? DOWNLOAD_REDIRECT_DEFAULTS : SEARCH_REDIRECT_DEFAULTS
	);

	onMount(() => {
		initAdState(/^zh/i.test(lang));
		if (showAds) ensureAdSdk(adsenseScriptUrl(), siteConfig.adsense.publisherId);
	});

	// 稳定的目标构造器：区块每次需要地址时读当前 hash
	function target(): string {
		return buildUrl(lang);
	}
</script>

<svelte:head>
	<title>{t(lang, 'redirect.title')}</title>
</svelte:head>

<div class="rd-page">
	<!-- 背景关键词：装饰用，不参与交互（真正的可点击外链在卡片里） -->
	<div class="rd-keywords-bg" aria-hidden="true">
		{#each siteConfig.redirectKeywordLinks.groups as group (group.title)}
			<div class="rd-kw-col">
				{#each group.keywords as keyword (keyword)}
					<span>{keyword}</span>
				{/each}
			</div>
		{/each}
	</div>

	<div class="rd-card">
		<div class="rd-card-glow"></div>
		<div class="rd-card-content">
			<span class="rd-spin-icon" aria-hidden="true"><Icon name="refresh" size={80} /></span>
			<CountdownBlock {lang} {delaySec} buildUrl={target} {metaRefresh} />

			{#if showAds}
				<div class="rd-ad-slot"><Ad type="horizontal" /></div>
			{/if}

			<!-- 正文：中转页唯一「有字」的地方，也是广告上下文 -->
			<section class="rd-intro">
				<h1 class="rd-title">{defaults.title}</h1>
				<p class="rd-desc">{defaults.description}</p>
			</section>

			{#if showAds}
				<div class="rd-ad-slot"><Ad type="auto" /></div>
			{/if}

			{#if kind === 'download'}
				<ol class="rd-steps">
					{#each DOWNLOAD_REDIRECT_DEFAULTS.steps as step, i (i)}
						<li>{step}</li>
					{/each}
				</ol>
			{/if}

			<KeywordLinks />

			{#if showAds}
				<div class="rd-ad-slot"><Ad type="fluid" /></div>
			{/if}

			{#if showAds}
				<div class="rd-ad-slot"><Ad type="autorelaxed" /></div>
			{/if}

			<p class="rd-skip">
				<button onclick={() => location.reload()}>{skipText}</button>
			</p>
		</div>
	</div>

	<!--
		机读默认内容：给明确看不到 / 不想看正文的爬虫再补一份结构化摘要。
		与上面的可见正文不重复堆叠关键词，只补「是什么、怎么用」。
	-->
	<div class="sr-defaults" aria-hidden="true">
		<h2>{defaults.title}</h2>
		<p>{defaults.description}</p>
		{#if kind === 'download'}
			<p>支持的脚本管理器：{DOWNLOAD_REDIRECT_DEFAULTS.managers.join('、')}</p>
		{:else}
			<ul>
				{#each SEARCH_REDIRECT_DEFAULTS.keywords as kw (kw)}
					<li>{kw}</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>

<style>
	:global(body) {
		margin: 0;
		overflow-x: hidden;
	}
	.rd-page {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 100vh;
		padding: 20px 16px 40px;
		background: transparent;
	}
	.rd-keywords-bg {
		position: fixed;
		inset: 0;
		display: flex;
		gap: 32px;
		padding: 40px 32px;
		pointer-events: none;
		user-select: none;
		z-index: 0;
		flex-wrap: wrap;
		align-content: center;
		justify-content: center;
	}
	.rd-kw-col {
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-width: 120px;
		flex: 1;
		max-width: 200px;
	}
	.rd-kw-col span {
		color: var(--md-sys-color-primary);
		font-size: 13px;
		font-weight: 500;
		opacity: 0.35;
		letter-spacing: 0.5px;
		white-space: nowrap;
		text-align: center;
	}
	.rd-card {
		position: relative;
		z-index: 1;
		width: 100%;
		max-width: 560px;
		background: var(--md-sys-color-surface-container);
		border: 1px solid var(--md-sys-color-outline-variant);
		border-radius: 20px;
		overflow: hidden;
	}
	.rd-card-glow {
		position: absolute;
		inset: 0;
		background: var(--md-sys-color-primary-container);
		pointer-events: none;
		opacity: 0.15;
	}
	.rd-card-content {
		position: relative;
		padding: 36px 24px 20px;
		display: flex;
		flex-direction: column;
		align-items: center;
	}
	.rd-spin-icon {
		font-size: var(--md-sys-typescale-display-large-size);
		color: var(--md-sys-color-primary);
		animation: spin 0.5s linear infinite;
		margin-bottom: 16px;
	}
	@keyframes spin {
		from {
			transform: rotate(0deg);
		}
		to {
			transform: rotate(360deg);
		}
	}
	.rd-ad-slot {
		width: 100%;
		margin: 8px 0;
	}
	.rd-intro {
		width: 100%;
		margin: 6px 0 2px;
		text-align: left;
	}
	.rd-title {
		margin: 0 0 6px;
		font-size: var(--md-sys-typescale-title-medium-size);
		font-weight: 600;
		color: var(--md-sys-color-on-surface);
		line-height: 1.4;
	}
	.rd-desc {
		margin: 0;
		font-size: var(--md-sys-typescale-body-small-size);
		line-height: 1.6;
		color: var(--md-sys-color-on-surface-variant);
	}
	.rd-steps {
		width: 100%;
		margin: 8px 0 4px;
		padding-left: 20px;
		font-size: var(--md-sys-typescale-body-small-size);
		line-height: 1.7;
		color: var(--md-sys-color-on-surface-variant);
	}
	.rd-skip {
		margin: 18px 0 6px;
		text-align: center;
	}
	.rd-skip :global(button) {
		display: inline-block;
		padding: 12px 36px;
		background: var(--md-sys-color-primary);
		color: var(--md-sys-color-on-primary);
		border: none;
		border-radius: 999px;
		font-size: 14px;
		font-weight: 500;
		cursor: pointer;
		letter-spacing: 0.3px;
		transition: all 0.2s ease;
	}
	.rd-skip :global(button:hover) {
		filter: brightness(1.06);
	}
	@media (max-width: 600px) {
		.rd-keywords-bg {
			display: none;
		}
	}
</style>
