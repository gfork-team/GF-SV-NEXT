<script lang="ts">
	/**
	 * 调试菜单浮窗（需求 22）。
	 *
	 * 入口：页脚时间连击 5 次（Footer 里实现），正常界面没有任何可见入口。
	 * 内容：站内跳转是否开新标签页 —— 默认开启，关闭后 download 跳转与站外链接仍然新标签页。
	 */
	import { t, type Lang } from '$i18n';
	import Icon from '$components/ui/Icon.svelte';
	import { closeDebugMenu, isDebugMenuOpen } from '$lib/ui-state.svelte';
	import { isNewTabEnabled, resetNewTabPreference, setNewTabEnabled } from '$lib/navigation.svelte';

	let { lang }: { lang: Lang } = $props();

	let open = $derived(isDebugMenuOpen());
	let newTab = $derived(isNewTabEnabled());
</script>

{#if open}
	<div class="dbg" role="dialog" aria-labelledby="dbg-title">
		<header class="dbg__head">
			<h2 class="dbg__title" id="dbg-title">
				<Icon name="tool" size={16} />
				{t(lang, 'debug.title')}
			</h2>
			<button
				type="button"
				class="ui-icon-btn ui-icon-btn--sm"
				aria-label={t(lang, 'debug.close')}
				onclick={closeDebugMenu}
			>
				<Icon name="close" size={18} />
			</button>
		</header>

		<div class="dbg__row">
			<span class="dbg__label">{t(lang, 'debug.new_tab_label')}</span>
			<button
				type="button"
				class="dbg__switch"
				role="switch"
				aria-checked={newTab}
				aria-label={t(lang, 'debug.new_tab_label')}
				onclick={() => setNewTabEnabled(!newTab)}
			>
				<span class="dbg__knob"></span>
			</button>
		</div>
		<p class="dbg__hint">{t(lang, 'debug.new_tab_hint')}</p>

		<div class="dbg__foot">
			<button
				type="button"
				class="ui-btn ui-btn--outlined ui-btn--sm"
				onclick={resetNewTabPreference}
			>
				{t(lang, 'debug.reset')}
			</button>
			{#if __APP_VERSION__ && __APP_VERSION__ !== 'dev'}
				<span class="dbg__ver"
					>v{__APP_VERSION__}{__APP_VERSION_TIME__
						? ` · ${__APP_VERSION_TIME__.slice(0, 10)}`
						: ''}</span
				>
			{/if}
		</div>

		<p class="dbg__tip">{t(lang, 'debug.tip')}</p>
	</div>
{/if}

<style>
	.dbg {
		position: fixed;
		right: 16px;
		bottom: 76px;
		z-index: 80;
		width: min(340px, calc(100vw - 32px));
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 14px 16px 12px;
		background: var(--md-sys-color-surface-container-high);
		color: var(--md-sys-color-on-surface);
		border: 1px solid var(--md-sys-color-outline-variant);
		border-radius: var(--md-sys-shape-corner-large);
		box-shadow: 0 8px 28px rgb(0 0 0 / 0.24);
	}
	.dbg__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.dbg__title {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 0;
		font-size: var(--md-sys-typescale-title-small-size);
		font-weight: 600;
		color: var(--md-sys-color-primary);
	}
	.dbg__row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.dbg__label {
		font-size: var(--md-sys-typescale-body-medium-size);
	}
	.dbg__hint,
	.dbg__tip {
		margin: 0;
		font-size: var(--md-sys-typescale-label-small-size);
		line-height: 1.5;
		color: var(--md-sys-color-on-surface-variant);
	}
	.dbg__foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.dbg__ver {
		font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
		font-size: var(--md-sys-typescale-label-small-size);
		color: var(--md-sys-color-on-surface-variant);
	}
	.dbg__switch {
		position: relative;
		flex: none;
		width: 52px;
		height: 32px;
		padding: 0;
		border: 1px solid var(--md-sys-color-outline);
		border-radius: var(--md-sys-shape-corner-full);
		background: var(--md-sys-color-surface-container-highest);
		cursor: pointer;
		transition:
			background-color var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard),
			border-color var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
	}
	.dbg__switch[aria-checked='true'] {
		background: var(--md-sys-color-primary);
		border-color: var(--md-sys-color-primary);
	}
	.dbg__switch:focus-visible {
		outline: 2px solid var(--md-sys-color-primary);
		outline-offset: 2px;
	}
	.dbg__knob {
		position: absolute;
		top: 3px;
		left: 3px;
		width: 24px;
		height: 24px;
		border-radius: 50%;
		background: var(--md-sys-color-surface);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.3);
		transition: transform var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
	}
	.dbg__switch[aria-checked='true'] .dbg__knob {
		transform: translateX(20px);
		background: var(--md-sys-color-on-primary);
	}
	@media (min-width: 840px) {
		.dbg {
			right: 24px;
			bottom: 84px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.dbg__switch,
		.dbg__knob {
			transition: none;
		}
	}
</style>
