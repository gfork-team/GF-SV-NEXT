<script lang="ts">
	import { siteConfig } from '$config';
	import { i18nConfig } from '$i18n';
	import RedirectInterstitial from '$components/features/RedirectInterstitial.svelte';

	/*
	 * 根路由 `/l`：prerender 的静态页，交给 JS 转发到 `/{默认语言}/l` + 原 hash。
	 * 旧实现是 `+page.ts` 里的 301 —— 那会丢掉 `#/路径`，而且 3xx 拿不到广告位。
	 * 现在与 `/s` 同构：meta refresh + JS 双保险（需求 14）。
	 */
	function buildUrl(): string {
		const hash = window.location.hash;
		const lang = i18nConfig.defaultLang;
		return window.location.origin + `/${lang}/l` + (hash && hash.indexOf('#/') === 0 ? hash : '');
	}

	const lang = i18nConfig.defaultLang;
</script>

<RedirectInterstitial
	{lang}
	delaySec={siteConfig.redirects.downloadDelaySec}
	{buildUrl}
	showAds={siteConfig.adsense.allowOnRedirectPages}
	kind="download"
/>
