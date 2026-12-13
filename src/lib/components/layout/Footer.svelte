<script lang="ts">
	import { t } from '$lib/i18n';
	import { getCurrentYear } from '$lib/utils';
	import { i18nConfig } from '$lib/i18n';
	import type { Lang } from '$lib/i18n';
	import { siteConfig } from '$config';
	import { navigate } from '$lib/navigation.svelte';
	import { openDebugMenu } from '$lib/ui-state.svelte';

	let { lang }: { lang: Lang } = $props();
	const year = getCurrentYear();

	const footerLinks = [
		{ href: '', key: 'nav.home' },
		{ href: '/help', key: 'nav.help' },
		{ href: '/about', key: 'nav.about' },
		/* 永久地址页：换线路的人是奔着这个入口来的，放页脚第一排最省事 */
		{ href: '/mirrors', key: 'nav.mirrors' }
	];

	/*
	 * 页脚「友情链接」（需求 10）：
	 * 每家搜索引擎 × 每个站点关键词各生成一条外链，链接文字就是「引擎 · 关键词」。
	 * 这样做的目的有两个：
	 * - 页脚本来就有大量重复的站内导航，换成关键词外链后，每条外链都带一个真实
	 *   查询串（例如 `bing.com/search?q=greasyfork`），搜索引擎能据此建立
	 *   「本站 ↔ 该关键词」的关联，属于最轻量的站外信号；
	 * - 访客点出去是搜索引擎结果页，落地页仍是他想找的脚本，不算跳出损失。
	 * `rel="nofollow"` 是刻意的：外链数量多，不 follow 才不会把权重摊薄。
	 */
	const searchLinks = $derived(
		siteConfig.footerSearch.enabled
			? siteConfig.footerSearch.engines.flatMap((engine) =>
					siteConfig.footerSearch.queries.map((query) => ({
						key: `${engine.name}:${query}`,
						label: query,
						engine: engine.name,
						href: engine.url + encodeURIComponent(query)
					}))
				)
			: []
	);

	/*
	 * 永久地址（需求 6/10）：不放进导航条，而是作为「隐式外链」沉在页脚最底部。
	 * 主地址（greasyfork.org.cn）加粗，其余是各条备用线路 —— 换域名时用户总能找回。
	 */
	const addresses = $derived(siteConfig.permanentAddresses);

	function switchLanguage(e: Event) {
		const select = e.target as HTMLSelectElement;
		const selectedOption = select.options[select.selectedIndex];
		const url = selectedOption.getAttribute('data-language-url');
		if (url) {
			navigate(url);
		}
	}

	/*
	 * 调试菜单入口（需求 22）：连击页脚构建时间 5 次（2.5s 内）呼出浮窗。
	 * 用原生 listener 而不是 onclick 属性，避免被当成可见的交互控件（a11y）。
	 */
	let timeEl = $state<HTMLElement | null>(null);
	let timeClicks = 0;
	let timeClickTimer: ReturnType<typeof setTimeout> | undefined;

	$effect(() => {
		const el = timeEl;
		if (!el) return;
		const onClick = () => {
			timeClicks += 1;
			if (timeClickTimer) clearTimeout(timeClickTimer);
			if (timeClicks >= 5) {
				timeClicks = 0;
				openDebugMenu();
				return;
			}
			timeClickTimer = setTimeout(() => (timeClicks = 0), 2500);
		};
		el.addEventListener('click', onClick);
		return () => {
			el.removeEventListener('click', onClick);
			if (timeClickTimer) clearTimeout(timeClickTimer);
		};
	});
</script>

<footer class="m3-footer">
	<div class="m3-footer-inner">
		<!-- Brand + Quick Links -->
		<div class="m3-footer-top">
			<a class="m3-footer-brand" href="/{lang}" data-sveltekit-preload-data="hover">
				<img
					src="/img/gforkg.svg"
					alt=""
					width="44"
					height="44"
					loading="lazy"
					class="m3-footer-brand-img"
				/>
				<span class="m3-footer-brand-text">
					<span class="m3-footer-brand-name">{t(lang, 'site.name')}</span>
					<span class="m3-footer-brand-tagline">{t(lang, 'site.tagline')}</span>
				</span>
			</a>

			<nav class="m3-footer-links" aria-label={t(lang, 'site.name')}>
				{#each footerLinks as link (link.href)}
					<a href="/{lang}{link.href}" class="m3-footer-link" data-sveltekit-preload-data="hover">
						{t(lang, link.key)}
					</a>
				{/each}
			</nav>
		</div>

		<!-- Sponsor Section -->
		<div class="m3-footer-sponsor">
			<p class="m3-footer-sponsor-text">
				{t(lang, 'footer.sponsor_title')}
				<a
					href={siteConfig.sponsor.url}
					target="_blank"
					rel="noopener noreferrer"
					class="m3-footer-link"
				>
					{siteConfig.sponsor.name}
				</a>
				{t(lang, 'footer.sponsor_title_suffix') || ''}
			</p>

			<a
				href={siteConfig.sponsor.url}
				target="_blank"
				rel="noopener noreferrer"
				class="m3-footer-sponsor-anchor"
			>
				<img
					src={siteConfig.sponsor.image}
					alt={t(lang, 'footer.sponsor_alt')}
					loading="lazy"
					class="m3-footer-sponsor-img"
				/>
			</a>
		</div>

		<!-- Bottom Bar -->
		<hr class="m3-footer-divider" />

		{#if searchLinks.length > 0 || addresses.length > 0}
			<div class="m3-footer-seo">
				{#if searchLinks.length > 0}
					<section class="m3-footer-seo-block">
						<h2 class="m3-footer-seo-title">{t(lang, 'footer.search_links')}</h2>
						<ul class="m3-footer-seo-list">
							{#each searchLinks as link (link.key)}
								<li>
									<a
										href={link.href}
										target="_blank"
										rel="noopener nofollow"
										class="m3-footer-seo-link"
										title="{link.engine} · {link.label}"
									>
										{link.engine}<span class="m3-footer-seo-sep" aria-hidden="true">·</span>{link
											.label}
									</a>
								</li>
							{/each}
						</ul>
					</section>
				{/if}

				{#if addresses.length > 0}
					<section class="m3-footer-seo-block">
						<h2 class="m3-footer-seo-title">{t(lang, 'footer.permanent_addresses')}</h2>
						<ul class="m3-footer-seo-list">
							{#each addresses as address (address.url)}
								<li>
									<a
										href={address.url}
										target="_blank"
										rel="noopener"
										class="m3-footer-seo-link"
										class:m3-footer-seo-link--primary={address.primary}
									>
										{address.label}
									</a>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			</div>
		{/if}

		<div class="m3-footer-bottom">
			<div class="m3-footer-bottom-meta">
				<a href="/{lang}/feedback" class="m3-footer-link" data-sveltekit-preload-data="hover">
					{t(lang, 'footer.feedback')}
				</a>
				<span class="m3-footer-sep" aria-hidden="true">·</span>
				<a
					href={siteConfig.github.repo}
					class="m3-footer-link"
					target="_blank"
					rel="noopener noreferrer">{t(lang, 'contact.github')}</a
				>
				<span class="m3-footer-sep" aria-hidden="true">·</span>
				<span class="m3-footer-copyright">
					{t(lang, 'footer.copyright').replace('{year}', String(year))}
					{#if __APP_VERSION__ && __APP_VERSION__ !== 'dev'}
						<span class="m3-footer-version">
							<a
								href={`${siteConfig.github.org}/commit/${__APP_VERSION__}`}
								target="_blank"
								rel="noopener noreferrer"
							>
								v{__APP_VERSION__}
							</a>
							{#if __APP_VERSION_TIME__}
								<time
									datetime={__APP_VERSION_TIME__}
									class="m3-footer-commit-time"
									bind:this={timeEl}
								>
									{__APP_VERSION_TIME__.slice(0, 10)}
								</time>
							{/if}
						</span>
					{/if}
				</span>
			</div>

			<form class="m3-footer-lang-form" onsubmit={(e) => e.preventDefault()}>
				<select
					id="locale-select"
					class="m3-footer-lang-select"
					aria-label={t(lang, 'language.select')}
					onchange={switchLanguage}
				>
					<option value="" disabled selected>
						{t(lang, 'language.select')}
					</option>
					{#each i18nConfig.supportedLangs as l (l)}
						<option value={l} data-language-url="/{l}" selected={l === lang}>
							{t(lang, `lang.${l}`)}
						</option>
					{/each}
				</select>
			</form>

			<div class="m3-footer-bottom-meta">
				<img
					src={siteConfig.footer.ratingImage}
					alt={t(lang, 'footer.rating_alt')}
					loading="lazy"
					width="40"
					height="40"
					class="m3-footer-rating-img"
				/>
				<span class="m3-footer-sep" aria-hidden="true">·</span>
				<span class="m3-footer-icp">
					{siteConfig.footer.icpNumber}｜
					<a
						href={siteConfig.footer.icpLink}
						target="_blank"
						rel="noopener noreferrer"
						class="m3-footer-link"
						title={siteConfig.footer.icpLink}
					>
						{siteConfig.footer.icpLabel}
					</a>
				</span>
			</div>
		</div>
	</div>
</footer>

<style>
	.m3-footer {
		border-top: 1px solid var(--md-sys-color-outline-variant);
		background: var(--md-sys-color-surface-container-lowest);
		margin-top: auto;
		font-size: var(--md-sys-typescale-body-small-size);
	}

	.m3-footer-inner {
		max-width: var(--md-sys-layout-max-width);
		margin: 0 auto;
		padding: 40px var(--md-sys-layout-side-margin) 28px;
		display: flex;
		flex-direction: column;
		gap: 20px;
	}

	/* Brand + quick links */
	.m3-footer-top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 20px 32px;
	}

	.m3-footer-brand {
		display: inline-flex;
		align-items: center;
		gap: 14px;
		color: inherit;
		text-decoration: none;
	}

	.m3-footer-brand-img {
		width: 44px;
		height: 44px;
		border-radius: var(--md-sys-shape-corner-medium);
		background: var(--md-sys-color-surface);
		border: 1px solid var(--md-sys-color-outline-variant);
	}

	.m3-footer-brand-text {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		line-height: 1.3;
	}

	.m3-footer-brand-name {
		font-size: var(--md-sys-typescale-title-medium-size);
		font-weight: 600;
		color: var(--md-sys-color-on-surface);
	}

	.m3-footer-brand-tagline {
		font-size: var(--md-sys-typescale-body-small-size);
		color: var(--md-sys-color-on-surface-variant);
	}

	.m3-footer-links {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 2px;
	}

	/* Link */
	.m3-footer-link {
		color: var(--md-sys-color-primary);
		text-decoration: none;
		transition: color var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
	}
	.m3-footer-link:hover {
		color: var(--md-sys-color-secondary);
		text-decoration: underline;
	}

	.m3-footer-links .m3-footer-link {
		display: inline-flex;
		align-items: center;
		padding: 6px 12px;
		border-radius: var(--md-sys-shape-corner-full);
		font-size: var(--md-sys-typescale-body-medium-size);
		color: var(--md-sys-color-on-surface-variant);
	}
	.m3-footer-links .m3-footer-link:hover {
		background: var(--md-sys-color-surface-variant);
		color: var(--md-sys-color-on-surface);
		text-decoration: none;
	}

	/* Sponsor */
	.m3-footer-sponsor {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
		text-align: center;
	}

	.m3-footer-sponsor-text {
		margin: 0;
		font-size: var(--md-sys-typescale-label-large-size);
		font-weight: 500;
		color: var(--md-sys-color-on-surface-variant);
		line-height: 1.5;
	}
	.m3-footer-sponsor-text a {
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	.m3-footer-sponsor-img {
		width: 360px;
		max-width: 90vw;
		height: auto;
		aspect-ratio: 360 / 54;
		object-fit: contain;
	}

	.m3-footer-sponsor-anchor {
		display: inline-block;
	}

	/* Divider */
	.m3-footer-divider {
		border: none;
		border-top: 1px solid var(--md-sys-color-outline-variant);
		margin: 4px 0 0;
	}

	/*
	 * 关键词外链区：视觉上刻意做「小、灰、密」——
	 * 它是给搜索引擎和爬虫看的结构化内容，不该跟导航抢注意力。
	 */
	.m3-footer-seo {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: 12px 32px;
		font-size: var(--md-sys-typescale-body-small-size);
	}
	.m3-footer-seo-title {
		margin: 0 0 6px;
		font-size: var(--md-sys-typescale-label-medium-size);
		font-weight: 600;
		color: var(--md-sys-color-on-surface-variant);
	}
	.m3-footer-seo-list {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 10px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.m3-footer-seo-link {
		color: var(--md-sys-color-on-surface-variant);
		text-decoration: none;
		opacity: 0.85;
	}
	.m3-footer-seo-link:hover {
		color: var(--md-sys-color-primary);
		text-decoration: underline;
		opacity: 1;
	}
	.m3-footer-seo-link--primary {
		color: var(--md-sys-color-primary);
		font-weight: 600;
		opacity: 1;
	}
	.m3-footer-seo-sep {
		margin: 0 2px;
		opacity: 0.5;
	}

	/* Bottom bar */
	.m3-footer-bottom {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 14px 24px;
	}

	.m3-footer-bottom-meta {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-size: var(--md-sys-typescale-body-small-size);
		color: var(--md-sys-color-on-surface-variant);
		line-height: 1.5;
	}

	.m3-footer-sep {
		opacity: 0.6;
		user-select: none;
	}

	.m3-footer-version {
		margin-left: 6px;
	}
	.m3-footer-version a {
		font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
		font-size: 0.92em;
		text-decoration: none;
	}
	.m3-footer-version a:hover {
		text-decoration: underline;
	}

	.m3-footer-icp {
		word-break: break-all;
	}

	.m3-footer-rating-img {
		width: 40px;
		height: 40px;
		user-select: none;
		pointer-events: none;
	}

	/* Language select */
	.m3-footer-lang-select {
		padding: 8px 12px;
		font-size: var(--md-sys-typescale-body-medium-size);
		font-family: inherit;
		color: var(--md-sys-color-on-surface);
		background: var(--md-sys-color-surface);
		border: 1px solid var(--md-sys-color-outline);
		border-radius: var(--md-sys-shape-corner-extra-small);
		cursor: pointer;
		transition: border-color var(--md-sys-motion-duration-short)
			var(--md-sys-motion-easing-standard);
		outline: none;
	}
	.m3-footer-lang-select:focus {
		border-color: var(--md-sys-color-primary);
		border-width: 2px;
	}

	@media (max-width: 720px) {
		.m3-footer-top {
			flex-direction: column;
			align-items: center;
			justify-content: center;
		}
		.m3-footer-links {
			justify-content: center;
		}
		.m3-footer-bottom {
			flex-direction: column;
			justify-content: center;
		}
		.m3-footer-bottom-meta {
			justify-content: center;
		}
	}
</style>
