import { SCHEMES } from '../src/lib/color-schemes.ts';

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const hexToRgb = (hex) => {
	const h = hex.replace('#', '');
	return [
		parseInt(h.slice(0, 2), 16) / 255,
		parseInt(h.slice(2, 4), 16) / 255,
		parseInt(h.slice(4, 6), 16) / 255
	];
};
const lum = (hex) => {
	const [r, g, b] = hexToRgb(hex).map(lin);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
	const x = lum(a);
	const y = lum(b);
	return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const oklab = (hex) => {
	const [r, g, b] = hexToRgb(hex).map(lin);
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
	];
};
const delta = (a, b) => {
	const x = oklab(a);
	const y = oklab(b);
	return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

for (const s of SCHEMES) {
	for (const mode of ['light', 'dark']) {
		const t = s[mode];
		console.log(
			`${s.id.padEnd(7)} ${mode.padEnd(5)} primary/surface ${ratio(t.primary, t.surface).toFixed(2)}  onPrimary/primary ${ratio(t.onPrimary, t.primary).toFixed(2)}  onSurfaceVariant/surface ${ratio(t.onSurfaceVariant, t.surface).toFixed(2)}  outline/surface ${ratio(t.outline, t.surface).toFixed(2)}`
		);
	}
}
const sumi = SCHEMES.find((s) => s.id === 'sumi');
console.log(
	'sumi tertiary vs error (light):',
	delta(sumi.light.tertiary, sumi.light.error).toFixed(3),
	ratio(sumi.light.tertiary, sumi.light.error).toFixed(2)
);
console.log(
	'sumi tertiary vs error (dark):',
	delta(sumi.dark.tertiary, sumi.dark.error).toFixed(3),
	ratio(sumi.dark.tertiary, sumi.dark.error).toFixed(2)
);
