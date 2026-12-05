<script lang="ts">
	/**
	 * 区域提示弹窗（需求 21）· 只挂在 lookup 页。
	 *
	 * 判定在 `$lib/region-notice.ts`：CA/US + 非 Google 相关 ASN 才弹；
	 * 判定时的 API 请求只在这里触发（弹窗要用的数据即请求结果），失败不弹。
	 * 「不再提醒」写 localStorage；不勾时本次会话也只弹一次。
	 */
	import { onMount } from 'svelte';
	import { t, type Lang } from '$i18n';
	import { siteConfig } from '$config';
	import Icon from '$components/ui/Icon.svelte';
	import {
		detectRegionAccess,
		dismissRegionNoticeForever,
		isRegionNoticeDismissed,
		markRegionNoticeShown,
		wasRegionNoticeShown
	} from '$lib/region-notice';

	let { lang }: { lang: Lang } = $props();

	let visible = $state(false);
	let country = $state<'US' | 'CA'>('US');
	let dontRemind = $state(false);

	onMount(() => {
		if (!siteConfig.regionNotice.enabled) return;
		if (isRegionNoticeDismissed() || wasRegionNoticeShown()) return;

		let cancelled = false;
		void detectRegionAccess().then((verdict) => {
			if (cancelled || !verdict.show) return;
			country = verdict.country;
			markRegionNoticeShown();
			visible = true;
		});
		return () => {
			cancelled = true;
		};
	});

	function close() {
		if (dontRemind) dismissRegionNoticeForever();
		visible = false;
	}

	function onBackdrop(event: MouseEvent) {
		if (event.target === event.currentTarget) close();
	}
</script>

{#if visible}
	<div class="rn" role="presentation" onclick={onBackdrop}>
		<div class="rn__card" role="dialog" aria-modal="true" aria-labelledby="rn-title">
			<button type="button" class="ui-icon-btn ui-icon-btn--sm rn__close" onclick={close}>
				<Icon name="close" size={18} />
				<span class="visually-hidden">{t(lang, 'region.ok')}</span>
			</button>

			<span class="rn__icon" aria-hidden="true"><Icon name="globe" size={28} /></span>

			<h2 class="rn__title" id="rn-title">{t(lang, 'region.title')}</h2>
			<p class="rn__body">
				{t(lang, 'region.body', { country: t(lang, `region.${country.toLowerCase()}`) })}
			</p>

			<a
				class="ui-btn ui-btn--filled rn__cta"
				href={siteConfig.regionNotice.officialUrl}
				target="_blank"
				rel="noopener noreferrer"
			>
				{t(lang, 'region.official')}
				<Icon name="external" size={16} />
			</a>

			<div class="rn__foot">
				<label class="rn__remember">
					<input type="checkbox" bind:checked={dontRemind} />
					<span>{t(lang, 'region.dismiss')}</span>
				</label>
				<button type="button" class="ui-btn ui-btn--outlined ui-btn--sm" onclick={close}>
					{t(lang, 'region.ok')}
				</button>
			</div>
		</div>
	</div>
{/if}

<style>
	.rn {
		position: fixed;
		inset: 0;
		z-index: 90;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 20px;
		background: rgb(0 0 0 / 0.45);
	}
	.rn__card {
		position: relative;
		width: min(420px, 100%);
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 26px 24px 20px;
		background: var(--md-sys-color-surface-container-high);
		color: var(--md-sys-color-on-surface);
		border: 1px solid var(--md-sys-color-outline-variant);
		border-radius: var(--md-sys-shape-corner-large);
		box-shadow: 0 12px 40px rgb(0 0 0 / 0.3);
	}
	.rn__close {
		position: absolute;
		top: 10px;
		right: 10px;
	}
	.rn__icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 52px;
		height: 52px;
		border-radius: var(--md-sys-shape-corner-full);
		background: var(--md-sys-color-primary-container);
		color: var(--md-sys-color-on-primary-container);
	}
	.rn__title {
		margin: 0;
		font-size: var(--md-sys-typescale-title-large-size);
		font-weight: 600;
	}
	.rn__body {
		margin: 0;
		font-size: var(--md-sys-typescale-body-medium-size);
		line-height: 1.7;
		color: var(--md-sys-color-on-surface-variant);
	}
	.rn__cta {
		align-self: flex-start;
	}
	.rn__foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		margin-top: 4px;
	}
	.rn__remember {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 32px;
		font-size: var(--md-sys-typescale-label-medium-size);
		color: var(--md-sys-color-on-surface-variant);
		cursor: pointer;
	}
	.rn__remember input {
		width: 18px;
		height: 18px;
		accent-color: var(--md-sys-color-primary);
	}
</style>
