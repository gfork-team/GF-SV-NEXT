/**
 * 冒烟测试：不依赖外部服务，起一个临时库和临时端口，走完「采集 → 聚合 → 后台」。
 * 运行：node test/smoke.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gfork-stats-'));

process.env.DB_PATH = path.join(temp, 'stats.db');
process.env.ADMIN_TOKEN = 'test-admin-token';
process.env.SESSION_SECRET = 'test-session-secret';
process.env.INGEST_TOKEN = 'test-ingest-token';
process.env.COOKIE_SECURE = '0';
process.env.RATE_LIMIT_PER_MINUTE = '1000';

const { createServer } = await import('../src/server.js');

const server = createServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

function collect(body, headers = {}) {
	return fetch(`${base}/api/collect`, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'x-gf-token': 'test-ingest-token',
			'x-gf-country': 'US',
			'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Test',
			...headers
		},
		body
	});
}

try {
	// 1) 健康检查
	const health = await fetch(`${base}/health`);
	assert.equal(health.status, 200);
	assert.equal((await health.json()).ok, true);

	// 2) 明文采集 + gzip 采集（同一访客，UV 只算一次）
	const payload = {
		s: 1,
		i: 'visitor-test-1',
		e: [
			['p', '/zh-hans', 'zh-hans', 'google.com'],
			['p', '/zh-hans/lookup', 'zh-hans', '-']
		]
	};
	const first = await collect(JSON.stringify(payload), { 'content-encoding': 'gzip' });
	assert.equal(first.status, 400, 'content-encoding 与实际 body 不符时应拒绝');

	const plain = await collect(JSON.stringify(payload));
	assert.equal(plain.status, 204);

	const gz = zlib.gzipSync(
		Buffer.from(
			JSON.stringify({ s: 1, i: 'visitor-test-1', e: [['p', '/zh-hans', 'zh-hans', '-']] })
		)
	);
	const compressed = await collect(gz);
	assert.equal(compressed.status, 204);

	const badToken = await fetch(`${base}/api/collect`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', 'x-gf-token': 'wrong' },
		body: JSON.stringify(payload)
	});
	assert.equal(badToken.status, 403);

	// 3) 未登录后台被拒
	const unauth = await fetch(`${base}/api/overview?days=7`);
	assert.equal(unauth.status, 401);

	// 4) 登录拿会话 cookie
	const login = await fetch(`${base}/admin/login`, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: 'token=test-admin-token',
		redirect: 'manual'
	});
	assert.equal(login.status, 303);
	const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
	assert.match(cookie, /^gf_admin=/);

	const overview = await fetch(`${base}/api/overview?days=7`, { headers: { cookie } });
	assert.equal(overview.status, 200);
	const data = await overview.json();
	assert.equal(data.pv, 3, '两次采集共 3 条 PV');
	assert.equal(data.uv, 1, '同一访客只算一个 UV');
	assert.equal(data.countries.find((row) => row.k === 'US')?.n, 3);
	assert.ok(data.pages.some((row) => row.k === '/zh-hans' && row.n === 2));
	assert.equal(data.series.length, 7);

	// 5) Bearer 口令也能读
	const bearer = await fetch(`${base}/api/overview?days=7`, {
		headers: { authorization: 'Bearer test-admin-token' }
	});
	assert.equal(bearer.status, 200);

	// 6) 非法 payload 被拒
	const badJson = await collect('{oops');
	assert.equal(badJson.status, 400);

	// 7) 超限请求体被拒
	const huge = Buffer.alloc(32 * 1024, 0x20);
	const tooLarge = await collect(huge);
	assert.equal(tooLarge.status, 413);

	console.log('smoke ok: health / collect(plain+gzip) / auth / overview / limits');
} finally {
	await new Promise((resolve) => server.close(resolve));
	fs.rmSync(temp, { recursive: true, force: true });
}
