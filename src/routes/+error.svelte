<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { adsenseScriptUrl, siteConfig } from '$config';
	import { ensureAdSdk, initAdState } from '$lib/ad-state.svelte';
	import Ad from '$components/features/Ad.svelte';
	import KeywordLinks from '$components/features/KeywordLinks.svelte';
	import Icon from '$components/ui/Icon.svelte';

	/*
	 * 错误页（404 / 5xx）。
	 *
	 * 与旧版的差别：
	 * 1. 不再自己注入 adsbygoogle.js —— 统一交给 `$lib/ad-state` 的单例注入，
	 *    否则「错误页渲染在 [lang] 布局里」时会出两份 SDK（already-have-ads）。
	 * 2. 页面有真实内容：可以搜索的输入框、常用入口、关键词外链、永久地址。
	 *    404 页是站内 PV 最高的页面之一，只有一句「找不到页面」等于白送。
	 * 3. 广告位从 2 个加到 4 个（顶部横幅 + 内容流 + 相关内容 + 底部），
	 *    仍然遵守「拿不到就塌缩」的规则，不留白坑。
	 */

	let locale = $derived((page.data as { lang?: string }).lang ?? 'zh-hans');
	let isZh = $derived(locale.startsWith('zh'));
	let isHant = $derived(locale === 'zh-hant');
	let homeHref = $derived(`/${locale}`);
	let status = $derived((page as { status?: number }).status ?? 404);

	let homeLabel = $derived(isHant ? '返回首頁' : isZh ? '返回首页' : 'Go Home');
	let notFoundTitle = $derived(
		status === 404
			? isHant
				? '找不到頁面'
				: isZh
					? '找不到页面'
					: 'Page Not Found'
			: isHant
				? '頁面出錯了'
				: isZh
					? '页面出错了'
					: 'Something went wrong'
	);
	let notFoundDesc = $derived(
		status === 404
			? isHant
				? '您訪問的頁面不存在、已被移動，或連結有誤。下面這些入口也許幫得上。'
				: isZh
					? '您访问的页面不存在、已被移动，或链接有误。下面这些入口也许帮得上。'
					: 'This page does not exist or has been moved. These links may help.'
			: isHant
				? '伺服器暫時出錯，稍後重試即可。'
				: isZh
					? '服务器暂时出错，稍后重试即可。'
					: 'The server hit an error. Please retry in a moment.'
	);
	let searchLabel = $derived(isHant ? '搜尋腳本' : isZh ? '搜索脚本' : 'Search scripts');
	let searchPlaceholder = $derived(
		isHant ? '輸入腳本名稱或關鍵詞' : isZh ? '输入脚本名称或关键词' : 'Script name or keyword'
	);
	let quickTitle = $derived(isHant ? '常用入口' : isZh ? '常用入口' : 'Quick links');
	let addressesTitle = $derived(isHant ? '永久地址' : isZh ? '永久地址' : 'Permanent addresses');

	onMount(() => {
		initAdState(isZh);
		ensureAdSdk(adsenseScriptUrl(), siteConfig.adsense.publisherId);
	});

	/** 404 页的搜索直接带到 lookup（走 search 参数，不再用 hash） */
	function onSearch(event: SubmitEvent) {
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		const data = new FormData(form);
		const q = String(data.get('q') || '').trim();
		if (!q) return;
		location.href = `/${locale}/lookup?q=${encodeURIComponent(q)}`;
	}
</script>

<svelte:head>
	<title>{notFoundTitle} - {siteConfig.name}</title>
	<meta name="robots" content="noindex, follow" />
</svelte:head>

<div class="e404">
	<main class="e404-card ui-card">
		<p class="e404-code" aria-hidden="true">{status}</p>
		<h1 class="e404-title">{notFoundTitle}</h1>
		<p class="e404-desc">{notFoundDesc}</p>

		<form class="e404-search" onsubmit={onSearch} role="search">
			<label class="e404-search-label" for="e404-q">{searchLabel}</label>
			<div class="e404-search-row">
				<input
					id="e404-q"
					name="q"
					type="search"
					autocomplete="off"
					placeholder={searchPlaceholder}
					class="e404-input"
				/>
				<button class="ui-btn ui-btn--filled" type="submit" aria-label={searchLabel}>
					<Icon name="search" size={18} />
				</button>
			</div>
		</form>

		<nav class="e404-quick" aria-label={quickTitle}>
			<span class="e404-quick-title">{quickTitle}</span>
			<a href={homeHref}>{homeLabel}</a>
			<a href={`/${locale}/applist`}>{isZh ? '脚本管理器' : 'Managers'}</a>
			<a href={`/${locale}/installing`}>{isZh ? '安装教程' : 'How to install'}</a>
			<a href={`/${locale}/help`}>{isZh ? '帮助' : 'Help'}</a>
		</nav>

		{#if siteConfig.adsense.enabled}
			<div class="e404-ad"><Ad type="horizontal" /></div>
		{/if}
	</main>

	<aside class="e404-extra">
		{#if siteConfig.adsense.enabled}
			<div class="e404-ad"><Ad type="fluid" /></div>
		{/if}

		<KeywordLinks variant="inline" />

		<div class="e404-addresses">
			<span class="e404-quick-title">{addressesTitle}</span>
			<ul>
				{#each siteConfig.permanentAddresses as address (address.url)}
					<li>
						<a
							href={address.url}
							target="_blank"
							rel="noopener"
							class:primary={address.primary}
						>{address.label}</a>
					</li>
				{/each}
			</ul>
		</div>

		{#if siteConfig.adsense.enabled}
			<div class="e404-ad"><Ad type="autorelaxed" /></div>
		{/if}

		<p class="e404-sponsor">
			Sponsored by <a href={siteConfig.sponsor.url} target="_blank" rel="noopener noreferrer"
				>{siteConfig.sponsor.name}</a
			>
		</p>
		<a href={siteConfig.sponsor.url} target="_blank" rel="noopener noreferrer">
			<img
				src={siteConfig.sponsor.image}
				alt="Sponsor"
				loading="lazy"
				width="400"
				height="60"
				class="e404-sponsor-img"
			/>
		</a>
	</aside>
</div>

<style>
	.e404 {
		position: relative;
		min-height: 100vh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding: 40px 20px;
		background: var(--md-sys-color-surface, #fafafa);
		color: var(--md-sys-color-on-surface, #1f1f1f);
		text-align: center;
	}
	.e404-card {
		position: relative;
		z-index: 1;
		width: 100%;
		max-width: 520px;
		padding: 40px 28px 32px;
		text-align: center;
	}
	.e404-code {
		font-size: 64px;
		font-weight: 300;
		color: var(--md-sys-color-primary);
		margin: 0;
		line-height: 1.1;
		letter-spacing: 2px;
	}
	.e404-title {
		font-size: var(--md-sys-typescale-headline-small-size);
		font-weight: 500;
		margin: 8px 0;
		color: var(--md-sys-color-on-surface);
	}
	.e404-desc {
		font-size: var(--md-sys-typescale-body-medium-size);
		color: var(--md-sys-color-on-surface-variant);
		margin: 0 0 20px;
		line-height: 1.7;
	}
	.e404-search {
		margin: 0 0 16px;
		text-align: left;
	}
	.e404-search-label {
		display: block;
		margin-bottom: 6px;
		font-size: var(--md-sys-typescale-label-medium-size);
		color: var(--md-sys-color-on-surface-variant);
	}
	.e404-search-row {
		display: flex;
		gap: 8px;
	}
	.e404-input {
		flex: 1;
		min-width: 0;
		padding: 10px 14px;
		font: inherit;
		color: var(--md-sys-color-on-surface);
		background: var(--md-sys-color-surface-container-high);
		border: 1px solid var(--md-sys-color-outline);
		border-radius: var(--md-sys-shape-corner-full);
		outline: none;
	}
	.e404-input:focus {
		border-color: var(--md-sys-color-primary);
	}
	.e404-quick {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 6px 14px;
		margin: 4px 0 12px;
		font-size: var(--md-sys-typescale-body-small-size);
	}
	.e404-quick-title {
		width: 100%;
		margin-bottom: 2px;
		color: var(--md-sys-color-on-surface-variant);
		font-weight: 600;
	}
	.e404-quick a,
	.e404-addresses a {
		color: var(--md-sys-color-primary);
		text-decoration: none;
	}
	.e404-quick a:hover,
	.e404-addresses a:hover {
		text-decoration: underline;
	}
	.e404-extra {
		position: relative;
		z-index: 1;
		width: 100%;
		max-width: 640px;
		margin-top: 28px;
		text-align: left;
	}
	.e404-ad {
		width: 100%;
		margin: 12px 0;
	}
	.e404-addresses {
		margin: 16px 0;
		font-size: var(--md-sys-typescale-body-small-size);
	}
	.e404-addresses ul {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 14px;
		margin: 6px 0 0;
		padding: 0;
		list-style: none;
	}
	.e404-addresses a.primary {
		font-weight: 600;
	}
	.e404-sponsor {
		margin: 24px 0 8px;
		font-size: var(--md-sys-typescale-body-medium-size);
		color: var(--md-sys-color-on-surface-variant);
	}
	.e404-sponsor a {
		color: var(--md-sys-color-primary);
	}
	.e404-sponsor-img {
		max-width: 100%;
		height: auto;
	}
	@media (max-width: 480px) {
		.e404-code {
			font-size: 48px;
		}
		.e404-card {
			padding: 32px 18px 24px;
		}
	}
</style>
