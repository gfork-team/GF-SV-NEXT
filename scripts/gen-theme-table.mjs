import fs from 'node:fs';

const { SCHEMES } = await import('../src/lib/color-schemes.ts');

const ROLES = [
	['primary', '主色'],
	['onPrimary', '主色上的文字'],
	['primaryContainer', '主色容器'],
	['onPrimaryContainer', '容器上的文字'],
	['secondary', '次色'],
	['onSecondary', '次色上的文字'],
	['secondaryContainer', '次色容器'],
	['onSecondaryContainer', '次色容器文字'],
	['tertiary', '第三色'],
	['onTertiary', '第三色上的文字'],
	['tertiaryContainer', '第三色容器'],
	['onTertiaryContainer', '第三色容器文字'],
	['error', '错误色'],
	['onError', '错误色文字'],
	['errorContainer', '错误容器'],
	['onErrorContainer', '错误容器文字'],
	['surface', '表面'],
	['onSurface', '表面文字'],
	['surfaceVariant', '表面变体'],
	['onSurfaceVariant', '表面变体文字'],
	['surfaceDim', '表面暗'],
	['surfaceBright', '表面亮'],
	['surfaceContainerLowest', '容器最低'],
	['surfaceContainerLow', '容器低'],
	['surfaceContainer', '容器'],
	['surfaceContainerHigh', '容器高'],
	['surfaceContainerHighest', '容器最高'],
	['background', '背景'],
	['onBackground', '背景文字'],
	['outline', '描边'],
	['outlineVariant', '描边变体'],
	['inverseSurface', '反色表面'],
	['inverseOnSurface', '反色表面文字'],
	['inversePrimary', '反色主色'],
	['scrim', '遮罩'],
	['shadow', '阴影'],
	['surfaceTint', '表面着色']
];

// Claude 第一轮给出的锚点角色（其余为 DSH 推导）
const ANCHOR_ROLES = new Set([
	'primary',
	'onPrimary',
	'primaryContainer',
	'onPrimaryContainer',
	'secondary',
	'secondaryContainer',
	'tertiary',
	'tertiaryContainer',
	'surface',
	'surfaceContainerLow',
	'surfaceContainerHigh',
	'onSurface'
]);

function row(mode) {
	const head = `| 角色 | ${SCHEMES.map((s) => s.label).join(' | ')} |`;
	const sep = `| --- | ${SCHEMES.map(() => '---').join(' | ')} |`;
	const body = ROLES.map(([key, label]) => {
		const mark = ANCHOR_ROLES.has(key) ? '' : ' †';
		return `| \`${key}\` ${label}${mark} | ${SCHEMES.map((s) => '`' + s[mode][key] + '`').join(' | ')} |`;
	});
	return [head, sep, ...body].join('\n');
}

const doc = `# 主题 token 对照表（生成文件）

> 由 \`scripts/gen-theme-table.mjs\` 从 \`src/lib/color-schemes.ts\` 生成，**不要手改**。
> 带 † 的角色是 DSH 按 OKLCH 明度结构推导的；其余来自 Claude 的 MD3 调色锚点。
> 设计说明见 [theme-palettes.md](theme-palettes.md)。

## 亮色（light）

${row('light')}

## 暗色（dark）

${row('dark')}
`;

fs.writeFileSync('docs/theme-tokens.md', doc);
console.log('wrote docs/theme-tokens.md', doc.length, 'chars');
