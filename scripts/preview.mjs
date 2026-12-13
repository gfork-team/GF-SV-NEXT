/**
 * 本地静态预览（模拟线上 nginx 的三条规则），仅用于验证构建产物。
 *
 *   node scripts/preview.mjs [port]        # 默认 5300
 *
 * 行为：
 * 1. 命中真实文件（预渲染页面 / 资源）——优先；
 * 2. `/{lang}/info/**` → `/{lang}/info?path=/…`（对应 deploy/nginx/info-rewrite.conf）；
 * 3. 其余未命中 → `200.html`（SPA 兜底）。
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname } from 'node:path';

const ROOT = 'build';
const PORT = Number(process.argv[2] || 5300);
/** --no-rewrite?? 200.html ??????? catch-all ??????? */
const REWRITE = !process.argv.includes('--no-rewrite');

const TYPES = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript',
	'.css': 'text/css',
	'.json': 'application/json',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.ico': 'image/x-icon',
	'.xml': 'application/xml',
	'.txt': 'text/plain',
	'.webmanifest': 'application/manifest+json'
};

async function tryFile(p) {
	for (const candidate of [join(ROOT, p), join(ROOT, p + '.html')]) {
		try {
			const info = await stat(candidate);
			if (info.isDirectory()) continue;
			return { file: candidate, body: await readFile(candidate) };
		} catch {
			/* 试下一个候选 */
		}
	}
	return null;
}

const server = createServer(async (req, res) => {
	const url = new URL(req.url, 'http://x');
	const path = decodeURIComponent(url.pathname);

	const deepInfo = REWRITE && path.match(/^\/(zh-hans|zh-hant|en|ja)\/info\/(.+)$/);
	if (deepInfo) {
		// 预渲染的热门脚本页优先命中真实文件
		const direct = await tryFile(path);
		if (direct) {
			res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
			return res.end(direct.body);
		}
		res.writeHead(302, { location: `/${deepInfo[1]}/info?path=/${deepInfo[2]}${url.search}` });
		return res.end();
	}

	const hit = await tryFile(path);
	if (hit) {
		res.writeHead(200, { 'content-type': TYPES[extname(hit.file)] || 'text/html; charset=utf-8' });
		return res.end(hit.body);
	}

	try {
		const body = await readFile(join(ROOT, '200.html'));
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
		res.end(body);
	} catch {
		res.writeHead(404);
		res.end('not found');
	}
});

server.listen(PORT, '127.0.0.1', () => console.log(`preview on http://127.0.0.1:${PORT}`));
