/**
 * 站内导航的「新标签页」策略。
 *
 * 规则（需求 22）：
 * - 默认所有站内点击跳转都开新标签页；开关只藏在调试菜单里（页脚时间连击），
 *   正常界面不出现任何入口。
 * - 到 download 页的跳转（含 /l 安装中转）与站外超链接恒用新标签页，
 *   不受开关影响 —— 前者是脚本安装流程，后者离开本站。
 * - 程序化导航一律走 `navigate()`，不要再直接 import `goto`，
 *   否则开关只对 `<a>` 生效、搜索提交之类的动作会漏掉。
 *
 * 模块级 rune：`initNavigation()` 在 layout 初始化时灌入 localStorage 的选择，
 * 之后 `setNewTabEnabled()` 是唯一写入路径（同步写回 localStorage）。
 */

import { goto } from '$app/navigation';

/** localStorage 键；删除即恢复默认 */
const NEW_TAB_KEY = 'gf-open-new-tab';

/** 默认开启：站内点击 → 新标签页 */
const DEFAULT_NEW_TAB = true;

let newTab = $state(DEFAULT_NEW_TAB);

function readStored(): boolean {
	try {
		const raw = localStorage.getItem(NEW_TAB_KEY);
		if (raw === '0') return false;
		if (raw === '1') return true;
	} catch {
		// 隐私模式下 localStorage 可能不可读，按默认处理
	}
	return DEFAULT_NEW_TAB;
}

/** 水合前调用一次（layout）：把上次的选择灌进响应式状态 */
export function initNavigation(): void {
	if (typeof window === 'undefined') return;
	newTab = readStored();
}

export function isNewTabEnabled(): boolean {
	return newTab;
}

export function setNewTabEnabled(value: boolean): void {
	newTab = value;
	try {
		localStorage.setItem(NEW_TAB_KEY, value ? '1' : '0');
	} catch {
		// 写不进去也不影响本次会话
	}
}

/** 调试菜单里的「恢复默认」 */
export function resetNewTabPreference(): void {
	try {
		localStorage.removeItem(NEW_TAB_KEY);
	} catch {
		/* 同上 */
	}
	newTab = DEFAULT_NEW_TAB;
}

/**
 * 是否是「下载 / 安装」类跳转：/download 页、/l 安装中转页。
 * 两类都恒用新标签页，所以这里按路径最后一段判断（兼容任意语言前缀）。
 */
function isDownloadTarget(url: URL): boolean {
	const segments = url.pathname.split('/').filter(Boolean);
	const last = segments[segments.length - 1];
	return last === 'download' || last === 'l';
}

/**
 * 打开新标签页。
 *
 * 用临时 `<a target="_blank">` 而不是 `window.open(href, '_blank', 'noopener')`：
 * 带 noopener 的 window.open 按规范返回 null，没法区分「被拦截」和「已打开」，
 * 之前的兜底会误判成被拦截、把当前页也带走。锚点点击既能享受用户手势免拦截，
 * rel=noopener 又能切断 opener。
 */
function openNewTab(href: string): void {
	const link = document.createElement('a');
	link.href = href;
	link.target = '_blank';
	link.rel = 'noopener noreferrer';
	link.style.display = 'none';
	document.body.appendChild(link);
	link.click();
	link.remove();
}

/** auto（按设置）/ new（强制新标签）/ same（强制当前页，下载中转自跳转用） */
export type NavMode = 'auto' | 'new' | 'same';

export function navigate(href: string, mode: NavMode = 'auto'): void {
	if (typeof window === 'undefined') return;
	// 一次性解析目标地址，不进 $state：URL 的可变性在这里没有意义
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const url = new URL(href, window.location.href);

	if (mode === 'new') {
		openNewTab(url.href);
		return;
	}
	if (mode === 'same') {
		void goto(url.pathname + url.search + url.hash);
		return;
	}
	if (newTab || url.origin !== window.location.origin || isDownloadTarget(url)) {
		openNewTab(url.href);
		return;
	}
	void goto(url.pathname + url.search + url.hash);
}

/**
 * 全局捕获阶段的链接拦截（LinkBehavior 挂载）。
 *
 * 只处理「左键、无修饰键、无 target/download、http(s)」的点击：
 * - 站外：无论设置如何都改道新标签页；
 * - 站内：设置开启或目标是 download / l 时改道，否则交回浏览器（SvelteKit 客户端导航）；
 * - 同页链接（纯 hash / 同 URL）一律不拦，交给浏览器。
 */
export function handleLinkClick(event: MouseEvent): void {
	if (event.defaultPrevented) return;
	if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
		return;

	const target = event.target as Element | null;
	const anchor = target?.closest?.('a');
	if (!anchor || !(anchor instanceof HTMLAnchorElement)) return;
	if (anchor.hasAttribute('download')) return;
	// 组件显式声明「不要新标签页」时退出（例如调试菜单内部）
	if (anchor.dataset.noNewTab !== undefined) return;

	const targetAttr = anchor.getAttribute('target');
	if (targetAttr && targetAttr !== '_self') return; // 站外 _blank 已由浏览器处理

	const raw = anchor.getAttribute('href');
	if (!raw || raw.startsWith('#')) return;

	let url: URL;
	try {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- 同上，一次性解析
		url = new URL(anchor.href, window.location.href);
	} catch {
		return;
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

	if (url.origin !== window.location.origin) {
		event.preventDefault();
		openNewTab(url.href);
		return;
	}

	const here = window.location;
	if (url.pathname === here.pathname && url.search === here.search) return;

	if (!newTab && !isDownloadTarget(url)) return;

	event.preventDefault();
	openNewTab(url.href);
}
