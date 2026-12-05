<script lang="ts">
	/**
	 * 全局链接改道（需求 22）：挂载在 layout，捕获阶段先于 SvelteKit 的路由点击处理。
	 * 具体规则见 `$lib/navigation.svelte.ts` 的 handleLinkClick。
	 */
	import { onMount } from 'svelte';
	import { handleLinkClick } from '$lib/navigation.svelte';

	onMount(() => {
		document.addEventListener('click', handleLinkClick, true);
		return () => document.removeEventListener('click', handleLinkClick, true);
	});
</script>
