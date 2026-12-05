/**
 * MD3 Color Tokens — 多主题配色（默认 Teal）
 *
 * 架构说明（保留自既有设计系统，勿破坏）：
 *   - 配色数据层：`color-schemes.ts`（5 套方案，每套完整 light / dark token）
 *   - 本文件是「应用层」：把 scheme 写进 :root、读写 localStorage、生成 anti-FOUC 脚本
 *   - app.css 的 `:root` 静态声明默认（Teal）light token，保证 JS 执行前首帧
 *     就是协调配色（无黑白闪变）
 *   - `getColorFoucScript()` 在 paint 前同步读取 localStorage（key：gf-theme / gf-color）
 *     并写入 token + data-theme，避免 hydrate 前闪色
 *
 * 可用方案：Teal（默认）/ 桜 Sakura / 柿 Kaki / 墨 Sumi / 苔 Koke。
 * 用户选择存在 `gf-color`；切回默认会删除该 key。
 */

import { siteConfig } from '$config';
import { SCHEMES, type ColorScheme, type ColorTokens } from './color-schemes';

export { SCHEMES };
export type { ColorScheme, ColorTokens };

/* ── Token property mapping ──────────────────────── */

const PROPERTY_MAP: [keyof ColorTokens, string][] = [
	// Primary
	['primary', '--md-sys-color-primary'],
	['onPrimary', '--md-sys-color-on-primary'],
	['primaryContainer', '--md-sys-color-primary-container'],
	['onPrimaryContainer', '--md-sys-color-on-primary-container'],
	// Secondary
	['secondary', '--md-sys-color-secondary'],
	['onSecondary', '--md-sys-color-on-secondary'],
	['secondaryContainer', '--md-sys-color-secondary-container'],
	['onSecondaryContainer', '--md-sys-color-on-secondary-container'],
	// Tertiary
	['tertiary', '--md-sys-color-tertiary'],
	['onTertiary', '--md-sys-color-on-tertiary'],
	['tertiaryContainer', '--md-sys-color-tertiary-container'],
	['onTertiaryContainer', '--md-sys-color-on-tertiary-container'],
	// Error
	['error', '--md-sys-color-error'],
	['onError', '--md-sys-color-on-error'],
	['errorContainer', '--md-sys-color-error-container'],
	['onErrorContainer', '--md-sys-color-on-error-container'],
	// Surface
	['surface', '--md-sys-color-surface'],
	['onSurface', '--md-sys-color-on-surface'],
	['surfaceVariant', '--md-sys-color-surface-variant'],
	['onSurfaceVariant', '--md-sys-color-on-surface-variant'],
	['surfaceDim', '--md-sys-color-surface-dim'],
	['surfaceBright', '--md-sys-color-surface-bright'],
	['surfaceContainerLowest', '--md-sys-color-surface-container-lowest'],
	['surfaceContainerLow', '--md-sys-color-surface-container-low'],
	['surfaceContainer', '--md-sys-color-surface-container'],
	['surfaceContainerHigh', '--md-sys-color-surface-container-high'],
	['surfaceContainerHighest', '--md-sys-color-surface-container-highest'],
	['background', '--md-sys-color-background'],
	['onBackground', '--md-sys-color-on-background'],
	// Outline
	['outline', '--md-sys-color-outline'],
	['outlineVariant', '--md-sys-color-outline-variant'],
	// Inverse
	['inverseSurface', '--md-sys-color-inverse-surface'],
	['inverseOnSurface', '--md-sys-color-inverse-on-surface'],
	['inversePrimary', '--md-sys-color-inverse-primary'],
	// Misc
	['scrim', '--md-sys-color-scrim'],
	['shadow', '--md-sys-color-shadow'],
	['surfaceTint', '--md-sys-color-surface-tint']
];

export function getScheme(id: string): ColorScheme {
	return SCHEMES.find((s) => s.id === id) ?? SCHEMES[0];
}

function resolveDefaultId(): string {
	const cfgId = siteConfig.defaultColorScheme;
	if (cfgId && SCHEMES.some((s) => s.id === cfgId)) return cfgId;
	return SCHEMES[0].id;
}

export function getDefaultSchemeId(): string {
	return resolveDefaultId();
}

export function getActiveSchemeId(): string {
	if (typeof localStorage === 'undefined') return resolveDefaultId();
	const saved = localStorage.getItem('gf-color');
	if (saved && SCHEMES.some((s) => s.id === saved)) return saved;
	return resolveDefaultId();
}

export function hasCustomScheme(): boolean {
	if (typeof localStorage === 'undefined') return false;
	const saved = localStorage.getItem('gf-color');
	return !!saved && SCHEMES.some((s) => s.id === saved) && saved !== resolveDefaultId();
}

export function saveSchemePreference(id: string) {
	localStorage.setItem('gf-color', id);
}

export function clearSchemePreference() {
	localStorage.removeItem('gf-color');
}

/**
 * Apply a color scheme to :root (tokens only, no localStorage write).
 * @param schemeId  scheme id
 * @param isDark    whether dark-mode tokens should be used
 */
export function applyColorScheme(schemeId: string, isDark: boolean) {
	if (typeof document === 'undefined') return;
	const scheme = getScheme(schemeId);
	const tokens = isDark ? scheme.dark : scheme.light;
	const root = document.documentElement;
	for (const [key, prop] of PROPERTY_MAP) {
		root.style.setProperty(prop, tokens[key]);
	}
	root.setAttribute('data-color-scheme', schemeId);
}

/**
 * Anti-FOUC 内联脚本（渲染于 <head>，paint 前同步执行）。
 * 读取 localStorage 的明暗/配色配置并立即应用 token + data-theme，
 * 使首帧即为最终配色，避免 hydrate 前的黑白/错色闪变。
 * 仅内嵌 token 数据，无外部依赖。
 */
export function getColorFoucScript(): string {
	const propNames = PROPERTY_MAP.map(([, p]) => p);
	const bundles: Record<string, [string[], string[]]> = {};
	for (const s of SCHEMES) {
		bundles[s.id] = [PROPERTY_MAP.map(([k]) => s.light[k]), PROPERTY_MAP.map(([k]) => s.dark[k])];
	}
	const propsJson = JSON.stringify(propNames);
	const dataJson = JSON.stringify(bundles);
	const defId = JSON.stringify(resolveDefaultId());
	return `(function(){var P=${propsJson},D=${dataJson},DEF=${defId};try{var t=localStorage.getItem('gf-theme'),dark=t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches),c=localStorage.getItem('gf-color'),id=(c&&D[c])?c:DEF,b=(D[id]||D[DEF])[dark?1:0],r=document.documentElement;for(var i=0;i<P.length;i++)r.style.setProperty(P[i],b[i]);r.setAttribute('data-color-scheme',id);if(t==='light'||t==='dark')r.setAttribute('data-theme',t)}catch(e){}})()`;
}
