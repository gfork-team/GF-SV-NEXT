<!--
  关键词外链云（中转页 /s /l 用）
  ------------------------------------------------------------------
  每个关键词都是一条指向 Bing 搜索的 <a>，链接文字就是关键词本身。
  这样做的两个目的（和 config.json → redirectPages.keywordLinks 对齐）：
  1. 中转页只停留 1–2 秒，页面上原本没有可索引的正文；关键词连成外链云之后
     既有文字密度、也有真实外部链接，广告与搜索爬虫都能读到内容。
  2. 外链是「站外」的，不会把权重漏给本站空页面，同时给访客一条离开即走的出口，
     中转页的跳出率不至于全算到本站头上。

  querySuffix 会拼到关键词后面（默认 `greasyfork 油猴脚本`），
  让搜索结果落在同一条赛道上。
-->
<script lang="ts">
	import { siteConfig } from '$config';

	let { variant = 'grid' }: { variant?: 'grid' | 'inline' } = $props();

	const cfg = $derived(siteConfig.redirectKeywordLinks);
	const suffix = $derived(cfg.querySuffix);

	function href(keyword: string): string {
		const q = suffix ? `${keyword} ${suffix}` : keyword;
		return cfg.engine + encodeURIComponent(q);
	}
</script>

{#if cfg.enabled && cfg.groups.length > 0}
	<div class="kw-links" class:kw-links--inline={variant === 'inline'}>
		{#each cfg.groups as group (group.title)}
			<section class="kw-group">
				<h2 class="kw-group-title">{group.title}</h2>
				<ul class="kw-group-list">
					{#each group.keywords as keyword (keyword)}
						<li>
							<a href={href(keyword)} target="_blank" rel="noopener nofollow" class="kw-link">
								{keyword}
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	</div>
{/if}

<style>
	.kw-links {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: 14px;
		width: 100%;
		margin: 16px 0 4px;
		text-align: left;
	}
	.kw-links--inline {
		grid-template-columns: 1fr;
		gap: 8px;
	}
	.kw-group-title {
		margin: 0 0 8px;
		font-size: var(--md-sys-typescale-label-large-size);
		font-weight: 600;
		color: var(--md-sys-color-on-surface-variant);
		letter-spacing: 0.2px;
	}
	.kw-group-list {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.kw-link {
		display: inline-block;
		padding: 4px 10px;
		font-size: 12px;
		line-height: 1.4;
		color: var(--md-sys-color-primary);
		background: var(--md-sys-color-surface-container-high);
		border: 1px solid var(--md-sys-color-outline-variant);
		border-radius: var(--md-sys-shape-corner-full);
		text-decoration: none;
		transition: background var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
	}
	.kw-link:hover {
		background: var(--md-sys-color-primary-container);
		color: var(--md-sys-color-on-primary-container);
		text-decoration: none;
	}
</style>
