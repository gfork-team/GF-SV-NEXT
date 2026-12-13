/**
 * 冒烟测试：起一个真实进程，验证路由、SS 校验与缓存头。
 *
 *   node test/smoke.mjs
 *
 * 需要外网的用例（/gftls 真打上游）失败不算致命：本机没网时只报 SKIP。
 */

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';

const PORT = 19090 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;

function ss() {
	const prefix = Math.floor(Date.now() / 1000).toString().substring(0, 8);
	return crypto.createHash('sha256').update(prefix, 'utf8').digest('hex').substring(0, 9);
}

const child = spawn(process.execPath, ['src/server.js'], {
	cwd: new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
	env: { ...process.env, PORT: String(PORT), MODE: 'api', LOG_LEVEL: 'warn', ENABLE_SS_CHECK: 'true' },
	stdio: ['ignore', 'inherit', 'inherit']
});

const results = [];
function check(name, ok, extra = '') {
	results.push({ name, ok });
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
}

async function waitReady(timeoutMs = 10000) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		try {
			const res = await fetch(`${BASE}/healthz`);
			if (res.ok) return true;
		} catch {
			/* 还没起来 */
		}
		await new Promise((r) => setTimeout(r, 150));
	}
	return false;
}

try {
	const ready = await waitReady();
	check('server boots and /healthz answers', ready);
	if (!ready) throw new Error('gateway did not start');

	const health = await (await fetch(`${BASE}/healthz`)).json();
	check('healthz reports mode', health.mode === 'api', JSON.stringify(health.cache));

	const bad = await fetch(`${BASE}/gftls/deadbeef1`, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: 'q=test'
	});
	check('bad ss is rejected', bad.status === 403, `status=${bad.status}`);

	const good = await fetch(`${BASE}/gftls/${ss()}`, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded', 'accept-language': 'zh-CN' },
		body: 'q=GitHub&per_page=5'
	});
	const text = await good.text();
	const isJson = text.trim().startsWith('{') || text.trim().startsWith('[');
	check('valid ss reaches upstream and returns JSON', good.status === 200 && isJson, `status=${good.status}`);

	const stats = await (await fetch(`${BASE}/gw/stats`)).json();
	check('stats counts requests', stats.counters.requests > 0, `requests=${stats.counters.requests}`);

	const unknown = await fetch(`${BASE}/nope`);
	check('unknown route is 404 in api mode', unknown.status === 404);
} finally {
	child.kill('SIGTERM');
	await new Promise((r) => setTimeout(r, 300));
	const failed = results.filter((r) => !r.ok).length;
	console.log(`\n${results.length - failed}/${results.length} passed`);
	process.exit(failed === 0 ? 0 : 1);
}
