<!--
  永久地址页（需求 6）
  ------------------------------------------------------------------
  目的很朴素：把「本站到底有哪些入口」讲清楚，并且**每个入口都指向 org.cn 系的主址**。
  加速站最怕的是某条线路被墙后用户找不到人，所以这一页要满足三件事：

  1. 全量列出（config.json → permanentAddresses，页脚用的是同一份数据，不会漂移）；
  2. 每一行都带一条指向 `https://greasyfork.org.cn` 的显式外链（主地址在前、加粗），
     让这一页成为指向主域的稳定内链集合；
  3. 顺手把官方源站（greasyfork.org）写清楚 —— 能直连的用户本就该用官方站，
     这既是内容，也是反哺（用户不流失到假站）。

  页面本身是纯静态的，不请求任何接口：地址列表在构建期就写进 HTML。
-->
<script lang="ts">
	import { t, type Lang } from '$i18n';
	import { siteConfig } from '$config';
	import Icon from '$components/ui/Icon.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let lang: Lang = $derived(data.lang);

	const primary = $derived(siteConfig.permanentAddresses.filter((a) => a.primary));
	const backups = $derived(siteConfig.permanentAddresses.filter((a) => !a.primary));

	/** 主域（org.cn 系）——所有备用线路都要有一条指向它的外链 */
	const orgCn = 'https://greasyfork.org.cn';

	let requestHost = $state('');
	$effect(() => {
		if (typeof window !== 'undefined') requestHost = window.location.host;
	});
</script>

<div class="mirrors ui-page">
	<header class="mirrors-head">
		<h1 class="mirrors-title">{t(lang, 'mirrors.title')}</h1>
		<p class="mirrors-desc">{t(lang, 'mirrors.description')}</p>
	</header>

	<section class="mirrors-section">
		<h2 class="mirrors-section-title">{t(lang, 'mirrors.primary')}</h2>
		<ul class="mirrors-list">
			{#each primary as address (address.url)}
				<li class="mirrors-item mirrors-item--primary">
					<a href={address.url} target="_blank" rel="noopener" class="mirrors-link">
						<Icon name="link" size={16} />
						{address.label}
					</a>
					{#if requestHost && requestHost === address.url.replace(/^https?:\/\//, '')}
						<span class="mirrors-badge">当前</span>
					{/if}
					<span class="mirrors-hint">
						<a href={address.url} target="_blank" rel="noopener">{address.url}</a>
					</span>
				</li>
			{/each}
		</ul>
	</section>

	<section class="mirrors-section">
		<h2 class="mirrors-section-title">{t(lang, 'mirrors.backup')}</h2>
		<ul class="mirrors-list">
			{#each backups as address (address.url)}
				<li class="mirrors-item">
					<a href={address.url} target="_blank" rel="noopener" class="mirrors-link">
						<Icon name="link" size={16} />
						{address.label}
					</a>
					{#if requestHost && requestHost === address.url.replace(/^https?:\/\//, '')}
						<span class="mirrors-badge">当前</span>
					{/if}
					<!-- 每条备用线路都再指一次主域：换线路之前先确认主域是否可用 -->
					<span class="mirrors-hint">
						<a href={orgCn} target="_blank" rel="noopener">{orgCn.replace('https://', '')}</a>
					</span>
				</li>
			{/each}
		</ul>
	</section>

	<section class="mirrors-section">
		<h2 class="mirrors-section-title">{t(lang, 'mirrors.official')}</h2>
		<p class="mirrors-text">{t(lang, 'mirrors.official_desc')}</p>
		<ul class="mirrors-list">
			<li class="mirrors-item">
				<a href="https://greasyfork.org/" target="_blank" rel="noopener" class="mirrors-link">
					<Icon name="link" size={16} />
					greasyfork.org
				</a>
			</li>
			<li class="mirrors-item">
				<a href="https://sleazyfork.org/" target="_blank" rel="noopener" class="mirrors-link">
					<Icon name="link" size={16} />
					sleazyfork.org
				</a>
			</li>
		</ul>
	</section>

	<section class="mirrors-section">
		<h2 class="mirrors-section-title">{t(lang, 'mirrors.why')}</h2>
		<p class="mirrors-text">{t(lang, 'mirrors.why_desc')}</p>
		<p class="mirrors-note">{t(lang, 'mirrors.note')}</p>
	</section>

	<p class="mirrors-back">
		<a href="/{lang}/" class="ui-btn ui-btn--tonal">{t(lang, 'nav.home')}</a>
	</p>
</div>

<style>
	.mirrors {
		max-width: 760px;
		margin: 0 auto;
		padding: 32px var(--md-sys-layout-side-margin) 56px;
	}
	.mirrors-head {
		margin-bottom: 24px;
	}
	.mirrors-title {
		margin: 0 0 8px;
		font-size: var(--md-sys-typescale-headline-medium-size);
		font-weight: 600;
		color: var(--md-sys-color-on-surface);
	}
	.mirrors-desc {
		margin: 0;
		font-size: var(--md-sys-typescale-body-medium-size);
		line-height: 1.7;
		color: var(--md-sys-color-on-surface-variant);
	}
	.mirrors-section {
		margin-top: 24px;
		padding: 16px 20px;
		border: 1px solid var(--md-sys-color-outline-variant);
		border-radius: var(--md-sys-shape-corner-medium);
		background: var(--md-sys-color-surface-container-low);
	}
	.mirrors-section-title {
		margin: 0 0 12px;
		font-size: var(--md-sys-typescale-title-small-size);
		font-weight: 600;
		color: var(--md-sys-color-on-surface);
	}
	.mirrors-list {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.mirrors-item {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
		font-size: var(--md-sys-typescale-body-medium-size);
	}
	.mirrors-item--primary .mirrors-link {
		font-weight: 600;
	}
	.mirrors-link {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--md-sys-color-primary);
		text-decoration: none;
		word-break: break-all;
	}
	.mirrors-link:hover {
		text-decoration: underline;
	}
	.mirrors-badge {
		padding: 1px 8px;
		font-size: var(--md-sys-typescale-label-small-size);
		color: var(--md-sys-color-on-secondary-container);
		background: var(--md-sys-color-secondary-container);
		border-radius: var(--md-sys-shape-corner-full);
	}
	.mirrors-hint {
		font-size: var(--md-sys-typescale-body-small-size);
		color: var(--md-sys-color-on-surface-variant);
	}
	.mirrors-hint a {
		color: inherit;
		text-decoration: none;
		opacity: 0.8;
	}
	.mirrors-hint a:hover {
		color: var(--md-sys-color-primary);
		text-decoration: underline;
	}
	.mirrors-text {
		margin: 0 0 10px;
		font-size: var(--md-sys-typescale-body-medium-size);
		line-height: 1.7;
		color: var(--md-sys-color-on-surface-variant);
	}
	.mirrors-note {
		margin: 0;
		font-size: var(--md-sys-typescale-body-small-size);
		color: var(--md-sys-color-on-surface-variant);
		opacity: 0.85;
	}
	.mirrors-back {
		margin-top: 28px;
		text-align: center;
	}
</style>
