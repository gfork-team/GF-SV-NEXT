<script lang="ts">
	import { siteConfig } from '$config';
	import { i18nConfig } from '$i18n';
	import { parseSearchParams, stringifySearchParams, type SearchParams } from '$lib/search-params';
	import RedirectInterstitial from '$components/features/RedirectInterstitial.svelte';

	/*
	 * 根路由 `/s`：prerender 的静态页，交给 JS 转发到 `/{默认语言}/s?qs`。
	 * 这里不再用 HTTP 301 —— 静态托管上的 301 会把 `?qs` 丢掉（需求 14）。
	 * `entry_locales[]` 是重复键的多值参数，必须走 $lib/search-params。
	 */
	function buildUrl(): string {
		const hash = window.location.hash;
		const hashQuery = hash.indexOf('#?') === 0 ? hash.substring(2) : '';
		const merged: SearchParams = {
			...parseSearchParams(window.location.search),
			...parseSearchParams(hashQuery)
		};
		const qs = stringifySearchParams(merged);
		const lang = i18nConfig.defaultLang;
		return qs ? `/${lang}/s?${qs}` : `/${lang}/s`;
	}

	const lang = i18nConfig.defaultLang;
</script>

<RedirectInterstitial
	{lang}
	delaySec={siteConfig.redirects.searchDelaySec}
	{buildUrl}
	showAds={siteConfig.adsense.allowOnRedirectPages}
	kind="search"
/>
