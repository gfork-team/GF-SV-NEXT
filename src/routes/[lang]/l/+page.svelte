<script lang="ts">
	import type { Lang } from '$i18n';
	import { siteConfig } from '$config';
	import RedirectInterstitial from '$components/features/RedirectInterstitial.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let lang: Lang = $derived(data.lang);

	function buildUrl(lang: Lang): string {
		const hash = window.location.hash;
		return (
			window.location.origin +
			'/' +
			lang +
			'/download' +
			/* 需求 12：路径用 ?path= 传，旧 #/… 链接转成同一形态再走 */
			(hash && hash.indexOf('#/') === 0
				? `?path=${encodeURIComponent('/' + hash.slice(2))}`
				: window.location.search)
		);
	}
</script>

<RedirectInterstitial
	{lang}
	delaySec={siteConfig.redirects.downloadDelaySec}
	{buildUrl}
	showAds={siteConfig.adsense.allowOnRedirectPages}
	kind="download"
/>
